import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { Connection, Model, QueryFilter, Types } from 'mongoose';
import { AuditLogService } from '../audit/audit-log.service';
import { AuditAction } from '../audit/schemas/audit-log.schema';
import type { AuthUser } from '../common/auth/auth-user';
import { AccountStatus, BookingStatus, ProviderType, Role } from '../common/enums';
import { paginate } from '../common/pagination';
import { hashPassword } from '../common/security/password';
import { FlightBooking } from '../flight-bookings/schemas/flight-booking.schema';
import { Airline } from '../flights/schemas/airline.schema';
import { HotelBooking } from '../hotel-bookings/schemas/hotel-booking.schema';
import { Hotel } from '../hotels/schemas/hotel.schema';
import { NotificationsService } from '../notifications/notifications.service';
import { NotificationType } from '../notifications/schemas/notification.schema';
import { accountView } from './auth.service';
import { AccountsQueryDto, CreateModeratorDto, UpdateProfileDto } from './dto/accounts.dto';
import { Session } from './schemas/session.schema';
import { User } from './schemas/user.schema';

const notFound = () => new NotFoundException({ code: 'ACCOUNT_NOT_FOUND', message: 'Account not found' });
@Injectable()
export class AccountsService {
  constructor(
    @InjectModel(User.name) private readonly users: Model<User>,
    @InjectModel(Session.name) private readonly sessions: Model<Session>,
    @InjectModel(FlightBooking.name) private readonly flights: Model<FlightBooking>,
    @InjectModel(HotelBooking.name) private readonly hotels: Model<HotelBooking>,
    @InjectModel(Airline.name) private readonly airlines: Model<Airline>,
    @InjectModel(Hotel.name) private readonly providers: Model<Hotel>,
    @InjectConnection() private readonly connection: Connection,
    private readonly audit: AuditLogService,
    private readonly notifications: NotificationsService,
  ) {}
  async updateProfile(id: string, dto: UpdateProfileDto) {
    const updates = Object.fromEntries(Object.entries(dto).filter(([, value]) => value != null));
    const user = await this.users.findOneAndUpdate(
      { _id: id, status: AccountStatus.ACTIVE },
      { $set: updates, ...(dto.phone === null && { $unset: { phone: 1 } }) },
      { runValidators: true, returnDocument: 'after' },
    );
    if (!user) throw notFound();
    return accountView(user);
  }
  async deactivate(id: string) {
    const now = new Date();
    await this.connection.transaction(async (transaction) => {
      const flight = await this.flights
        .exists({
          userId: { $in: [new Types.ObjectId(id), id] },
          status: BookingStatus.CONFIRMED,
          'segments.departureAt': { $gt: now },
        })
        .session(transaction);
      const hotel = await this.hotels
        .exists({
          userId: { $in: [new Types.ObjectId(id), id] },
          status: BookingStatus.CONFIRMED,
          checkOut: { $gt: now },
        })
        .session(transaction);
      if (flight || hotel)
        throw new ConflictException({
          code: 'UPCOMING_BOOKINGS',
          message: 'Cancel upcoming confirmed bookings before deactivating your account',
        });
      const updated = await this.users.updateOne(
        { _id: id, role: Role.USER, status: AccountStatus.ACTIVE },
        { $set: { status: AccountStatus.DEACTIVATED, statusChangedAt: now } },
        { session: transaction },
      );
      if (!updated.matchedCount) throw notFound();
      await this.sessions.updateMany(
        { userId: id, revokedAt: null },
        { $set: { revokedAt: now } },
        { session: transaction },
      );
      // A-50: public content queries check author status; moderation isHidden flags stay untouched.
    });
    return { message: 'Account deactivated' };
  }
  async createModerator(actor: AuthUser, dto: CreateModeratorDto) {
    const expected = dto.role === Role.AIRLINE_MODERATOR ? ProviderType.AIRLINE : ProviderType.HOTEL;
    if (dto.moderatorAssignment.providerType !== expected)
      throw new BadRequestException({
        code: 'INVALID_ASSIGNMENT',
        message: 'Moderator role and provider type must match',
        details: [{ field: 'moderatorAssignment.providerType', messages: ['Must match the moderator role'] }],
      });
    const exists =
      expected === ProviderType.AIRLINE
        ? await this.airlines.exists({ _id: dto.moderatorAssignment.providerId })
        : await this.providers.exists({ _id: dto.moderatorAssignment.providerId });
    if (!exists) throw new NotFoundException({ code: 'PROVIDER_NOT_FOUND', message: 'Provider not found' });
    const passwordHash = await hashPassword(dto.temporaryPassword);
    return this.connection.transaction(async (transaction) => {
      const [user] = await this.users.create(
        [
          {
            name: dto.name,
            email: dto.email,
            role: dto.role,
            moderatorAssignment: dto.moderatorAssignment,
            passwordHash,
            mustChangePassword: true,
          },
        ],
        { session: transaction },
      );
      await this.audit.log(
        { actor, action: AuditAction.MODERATOR_CREATED, targetType: 'USER', targetId: user._id.toString() },
        transaction,
      );
      return accountView(user);
    });
  }
  async list(query: AccountsQueryDto) {
    const filter: QueryFilter<User> = {};
    if (query.role) filter.role = query.role;
    if (query.status) filter.status = query.status;
    if (query.search) {
      const literal = query.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.$or = [{ name: { $regex: literal, $options: 'i' } }, { email: { $regex: literal, $options: 'i' } }];
    }
    const page = await paginate(this.users, filter, query, {
      allowedSort: ['createdAt', 'name', 'email', 'role', 'status'],
      defaultSort: '-createdAt',
      projection: 'name email role status createdAt',
    });
    return {
      ...page,
      items: page.items.map((item) => {
        const row = item as User & { _id: Types.ObjectId };
        return {
          id: row._id.toString(),
          name: row.name,
          email: row.email,
          role: row.role,
          status: row.status,
          createdAt: row.createdAt,
        };
      }),
    };
  }
  async changeStatus(actor: AuthUser, id: string, status: AccountStatus.ACTIVE | AccountStatus.SUSPENDED) {
    return this.connection.transaction(async (transaction) => {
      const user = await this.users.findById(id).session(transaction);
      if (!user) throw notFound();
      if (user.role === Role.ADMIN)
        throw new ForbiddenException({
          code: 'ADMIN_ACCOUNT_PROTECTED',
          message: 'This endpoint manages users and moderators only',
        });
      if (user.status === status) return accountView(user);
      const now = new Date();
      user.status = status;
      user.statusChangedAt = now;
      await user.save({ session: transaction });
      await this.sessions.updateMany(
        { userId: id, revokedAt: null },
        { $set: { revokedAt: now } },
        { session: transaction },
      );
      const suspended = status === AccountStatus.SUSPENDED;
      await this.audit.log(
        {
          actor,
          action: suspended ? AuditAction.ACCOUNT_SUSPENDED : AuditAction.ACCOUNT_REACTIVATED,
          targetType: 'USER',
          targetId: id,
        },
        transaction,
      );
      await this.notifications.notify(
        {
          userId: id,
          type: suspended ? NotificationType.ACCOUNT_SUSPENDED : NotificationType.ACCOUNT_REACTIVATED,
          title: suspended ? 'Account suspended' : 'Account reactivated',
          message: suspended
            ? 'An administrator suspended your account. Existing bookings remain valid.'
            : 'Your account has been reactivated. You can log in again.',
          link: { resourceType: 'USER', resourceId: id },
        },
        transaction,
      );
      return accountView(user);
    });
  }
  async resetPassword(actor: AuthUser, id: string, temporaryPassword: string) {
    const passwordHash = await hashPassword(temporaryPassword);
    await this.connection.transaction(async (transaction) => {
      const user = await this.users.findById(id).session(transaction);
      if (!user) throw notFound();
      if (user.role === Role.ADMIN)
        throw new ForbiddenException({
          code: 'ADMIN_ACCOUNT_PROTECTED',
          message: 'This endpoint resets user and moderator passwords only',
        });
      user.passwordHash = passwordHash;
      user.mustChangePassword = true;
      user.failedLoginCount = 0;
      user.lockedUntil = null;
      await user.save({ session: transaction });
      await this.sessions.updateMany(
        { userId: id, revokedAt: null },
        { $set: { revokedAt: new Date() } },
        { session: transaction },
      );
      await this.audit.log(
        { actor, action: AuditAction.PASSWORD_RESET_BY_ADMIN, targetType: 'USER', targetId: id },
        transaction,
      );
    });
    return { message: 'Temporary password set; password change required at next login' };
  }
}
