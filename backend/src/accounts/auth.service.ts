import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { Connection, Model, Types } from 'mongoose';
import { createHash } from 'node:crypto';
import { LIMITS } from '../common/constants';
import { AccountStatus, Role } from '../common/enums';
import { hashPassword, verifyPassword } from '../common/security/password';
import { ChangePasswordDto, LoginDto, RegisterDto } from './dto/accounts.dto';
import { Session } from './schemas/session.schema';
import { User, UserDocument } from './schemas/user.schema';
import { TokenService } from './token.service';

export const IDLE_MS = LIMITS.sessionIdleMinutes * 60_000;
export const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex');
export function accountView(user: UserDocument) {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: user.role,
    status: user.status,
    phone: user.phone,
    preferredCurrency: user.preferredCurrency,
    mustChangePassword: user.mustChangePassword,
    createdAt: user.createdAt,
    ...(user.moderatorAssignment
      ? {
          moderatorAssignment: {
            providerType: user.moderatorAssignment.providerType,
            providerId: user.moderatorAssignment.providerId.toString(),
          },
        }
      : {}),
  };
}
export function assertActive(user: User): void {
  if (user.status !== AccountStatus.ACTIVE)
    throw new ForbiddenException({
      code: user.status === AccountStatus.SUSPENDED ? 'ACCOUNT_SUSPENDED' : 'ACCOUNT_DEACTIVATED',
      message: user.status === AccountStatus.SUSPENDED ? 'Account suspended' : 'Account deactivated',
    });
}
export function passwordChangeRequired(): never {
  throw new ForbiddenException({ code: 'PASSWORD_CHANGE_REQUIRED', message: 'Password change required' });
}
const invalidCredentials = () =>
  new UnauthorizedException({ code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' });
const expiredSession = () =>
  new UnauthorizedException({ code: 'SESSION_EXPIRED', message: 'Session expired; log in again' });

@Injectable()
export class AuthService {
  constructor(
    @InjectModel(User.name) private readonly users: Model<User>,
    @InjectModel(Session.name) private readonly sessions: Model<Session>,
    @InjectConnection() private readonly connection: Connection,
    private readonly tokens: TokenService,
  ) {}
  async register(dto: RegisterDto) {
    try {
      const user = await this.users.create({
        name: dto.name,
        email: dto.email,
        passwordHash: await hashPassword(dto.password),
        role: Role.USER,
        termsAcceptedAt: new Date(),
      });
      return accountView(user);
    } catch (error) {
      if ((error as { code?: number }).code === 11000)
        throw new BadRequestException({
          code: 'VALIDATION_FAILED',
          message: 'Email is already registered',
          details: [{ field: 'email', messages: ['Email is already registered'] }],
        });
      throw error;
    }
  }
  private checkLock(user: User): void {
    if (user.lockedUntil && user.lockedUntil.getTime() > Date.now())
      throw new HttpException(
        {
          code: 'ACCOUNT_LOCKED',
          message: `Account locked; try again in ${Math.ceil((user.lockedUntil.getTime() - Date.now()) / 1000)} seconds`,
        },
        423,
      );
  }
  async login(dto: LoginDto, userAgent?: string) {
    const user = await this.users.findOne({ email: dto.email }).select('+passwordHash');
    if (!user) throw invalidCredentials();
    assertActive(user);
    this.checkLock(user);
    const matches =
      Buffer.byteLength(dto.password, 'utf8') <= 72 && (await verifyPassword(dto.password, user.passwordHash));
    const now = new Date();
    const available = {
      _id: user._id,
      passwordHash: user.passwordHash,
      status: AccountStatus.ACTIVE,
      $or: [{ lockedUntil: null }, { lockedUntil: { $lte: now } }],
    };
    if (!matches) {
      // One atomic pipeline prevents parallel failures from losing increments or extending a live lock.
      const updated = await this.users.findOneAndUpdate(
        available,
        [
          {
            $set: {
              failedLoginCount: {
                $add: [
                  {
                    $cond: [
                      { $and: [{ $ne: ['$lockedUntil', null] }, { $lte: ['$lockedUntil', now] }] },
                      0,
                      '$failedLoginCount',
                    ],
                  },
                  1,
                ],
              },
            },
          },
          {
            $set: {
              lockedUntil: {
                $cond: [
                  { $gte: ['$failedLoginCount', LIMITS.failedLoginsBeforeLock] },
                  new Date(now.getTime() + LIMITS.lockMinutes * 60_000),
                  null,
                ],
              },
            },
          },
        ],
        { returnDocument: 'after', updatePipeline: true },
      );
      if (updated) this.checkLock(updated);
      else {
        const latest = await this.users.findById(user._id);
        if (latest) {
          assertActive(latest);
          this.checkLock(latest);
        }
      }
      throw invalidCredentials();
    }
    const sessionId = new Types.ObjectId();
    const refresh = this.tokens.issue('refresh', user._id.toString(), sessionId.toString());
    const account = await this.connection.transaction(async (transaction) => {
      const current = await this.users.findOneAndUpdate(
        available,
        { $set: { failedLoginCount: 0, lockedUntil: null, lastLoginAt: now } },
        { session: transaction, returnDocument: 'after' },
      );
      if (!current) {
        const latest = await this.users.findById(user._id).session(transaction);
        if (latest) {
          assertActive(latest);
          this.checkLock(latest);
        }
        throw invalidCredentials();
      }
      await this.sessions.create(
        [
          {
            _id: sessionId,
            userId: user._id,
            refreshTokenHash: tokenHash(refresh),
            lastActivityAt: now,
            expiresAt: new Date(now.getTime() + IDLE_MS),
            userAgent: userAgent?.slice(0, 300),
          },
        ],
        { session: transaction },
      );
      return current;
    });
    return {
      account: accountView(account),
      access: this.tokens.issue('access', user._id.toString(), sessionId.toString()),
      refresh,
    };
  }
  async authenticate(access: unknown) {
    const claims = this.tokens.verify(access, 'access');
    const user = await this.users.findById(claims.sub);
    if (!user) throw expiredSession();
    assertActive(user);
    const now = new Date();
    const session = await this.sessions.findOneAndUpdate(
      { _id: claims.sid, userId: user._id, revokedAt: null, expiresAt: { $gt: now } },
      { $max: { lastActivityAt: now, expiresAt: new Date(now.getTime() + IDLE_MS) } },
    );
    if (!session) throw expiredSession();
    return { user, sessionId: claims.sid };
  }
  async refresh(raw: unknown) {
    const claims = this.tokens.verify(raw, 'refresh');
    const user = await this.users.findById(claims.sub);
    if (!user) throw expiredSession();
    assertActive(user);
    if (user.mustChangePassword) passwordChangeRequired();
    const now = new Date();
    const refresh = this.tokens.issue('refresh', claims.sub, claims.sid);
    const session = await this.sessions.findOneAndUpdate(
      {
        _id: claims.sid,
        userId: user._id,
        refreshTokenHash: tokenHash(raw as string),
        revokedAt: null,
        expiresAt: { $gt: now },
      },
      {
        $set: { refreshTokenHash: tokenHash(refresh) },
        $max: { lastActivityAt: now, expiresAt: new Date(now.getTime() + IDLE_MS) },
      },
    );
    if (!session) throw expiredSession();
    return { account: accountView(user), access: this.tokens.issue('access', claims.sub, claims.sid), refresh };
  }
  async logout(access: unknown, refresh: unknown): Promise<void> {
    // Idempotent and usable with expired access cookies. Invalid cookies are still cleared by the controller.
    for (const [raw, kind] of [
      [refresh, 'refresh'],
      [access, 'access'],
    ] as const) {
      if (!raw) continue;
      try {
        const claims = this.tokens.verify(raw, kind);
        await this.sessions.updateOne(
          {
            _id: claims.sid,
            userId: claims.sub,
            revokedAt: null,
            ...(kind === 'refresh' ? { refreshTokenHash: tokenHash(raw as string) } : {}),
          },
          { $set: { revokedAt: new Date() } },
        );
      } catch (error) {
        if (!(error instanceof UnauthorizedException)) throw error;
      }
    }
  }
  async changePassword(id: string, dto: ChangePasswordDto) {
    const user = await this.users.findById(id).select('+passwordHash');
    if (
      !user ||
      Buffer.byteLength(dto.currentPassword, 'utf8') > 72 ||
      !(await verifyPassword(dto.currentPassword, user.passwordHash))
    )
      throw invalidCredentials();
    if (await verifyPassword(dto.newPassword, user.passwordHash))
      throw new BadRequestException({ code: 'PASSWORD_UNCHANGED', message: 'Choose a different password' });
    const passwordHash = await hashPassword(dto.newPassword);
    await this.connection.transaction(async (transaction) => {
      const result = await this.users.updateOne(
        { _id: id, passwordHash: user.passwordHash, status: AccountStatus.ACTIVE },
        { $set: { passwordHash, mustChangePassword: false, failedLoginCount: 0, lockedUntil: null } },
        { session: transaction },
      );
      if (!result.matchedCount)
        throw new ConflictException({ code: 'ACCOUNT_CHANGED', message: 'Account changed; log in again' });
      await this.sessions.updateMany(
        { userId: id, revokedAt: null },
        { $set: { revokedAt: new Date() } },
        { session: transaction },
      );
    });
    return { message: 'Password changed; log in again' };
  }
  async me(id: string) {
    const user = await this.users.findById(id);
    if (!user) throw expiredSession();
    return accountView(user);
  }
}
