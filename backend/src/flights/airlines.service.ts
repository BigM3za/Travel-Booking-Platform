// Owner: Member 3. FLT-01 airline profile and list, FLT-08/FLT-09 policies, and provider-status contract integration for Member 2.
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, Model, QueryFilter } from 'mongoose';
import { AuditLogService } from '../audit/audit-log.service';
import { AuditAction } from '../audit/schemas/audit-log.schema';
import type { AuthUser } from '../common/auth/auth-user';
import { Paginated } from '../common/dto/paginated.dto';
import { Role } from '../common/enums';
import { paginate } from '../common/pagination';
import { SetBaggagePolicyDto, SetCancellationPolicyDto } from './dto/airline-policy.dto';
import { AirlineListQueryDto } from './dto/airline-list.dto';
import { CreateAirlineDto, UpdateAirlineDto } from './dto/airline.dto';
import { Airline, AirlineDocument } from './schemas/airline.schema';

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

@Injectable()
export class AirlinesService {
  constructor(
    @InjectModel(Airline.name) private readonly providers: Model<Airline>,
    private readonly audit: AuditLogService,
  ) {}

  /**
   * FLT-01, GEN-07: an admin creates an airline. The airline and its AIRLINE_CREATED audit entry are written in one
   * transaction, so there is never one without the other. A duplicate code gives 409 DUPLICATE (unique index).
   */
  async create(dto: CreateAirlineDto, user: AuthUser): Promise<AirlineDocument> {
    const session = await this.providers.db.startSession();
    try {
      let airline!: AirlineDocument;
      await session.withTransaction(async () => {
        const [created] = await this.providers.create([{ name: dto.name, code: dto.code }], { session });
        airline = created;
        await this.audit.log(
          {
            actor: user,
            action: AuditAction.AIRLINE_CREATED,
            targetType: 'AIRLINE',
            targetId: String(created._id),
            details: { name: created.name, code: created.code },
          },
          session,
        );
      });
      return airline;
    } finally {
      await session.endSession();
    }
  }

  /**
   * FLT-01: list airlines (GET /api/airlines). Everyone sees active airlines; admins also see deactivated ones
   * and can filter them with isActive (ACC-15). Empty result is 200 with items: [].
   */
  list(query: AirlineListQueryDto, user?: AuthUser): Promise<Paginated<Airline>> {
    const filter: QueryFilter<Airline> = {};
    if (user?.role !== Role.ADMIN) filter.isActive = true;
    else if (query.isActive !== undefined) filter.isActive = query.isActive;
    if (query.search) filter.name = { $regex: escapeRegex(query.search), $options: 'i' };
    return paginate(this.providers, filter, query, {
      allowedSort: ['name', 'code', 'createdAt'],
      defaultSort: 'name',
      projection: 'name code logo isActive createdAt',
    });
  }

  /** FLT-01: read one airline. */
  async findOne(id: string): Promise<AirlineDocument> {
    const airline = await this.providers.findById(id);
    if (!airline) throw new NotFoundException({ code: 'AIRLINE_NOT_FOUND', message: 'Airline not found' });
    return airline;
  }

  /** FLT-01: the assigned moderator edits name and/or code. */
  async update(id: string, dto: UpdateAirlineDto): Promise<AirlineDocument> {
    const changes: Partial<Pick<Airline, 'name' | 'code'>> = {};
    if (dto.name !== undefined) changes.name = dto.name;
    if (dto.code !== undefined) changes.code = dto.code;
    if (Object.keys(changes).length === 0) {
      throw new BadRequestException({ code: 'NOTHING_TO_UPDATE', message: 'Send at least one of: name, code' });
    }
    const airline = await this.providers.findByIdAndUpdate(
      id,
      { $set: changes },
      { returnDocument: 'after', runValidators: true },
    );
    if (!airline) throw new NotFoundException({ code: 'AIRLINE_NOT_FOUND', message: 'Airline not found' });
    return airline;
  }

  /** FLT-08: set or replace the airline's baggage policy. */
  async setBaggagePolicy(id: string, dto: SetBaggagePolicyDto): Promise<AirlineDocument> {
    const airline = await this.providers.findByIdAndUpdate(
      id,
      { $set: { baggagePolicy: { extraBagPrice: dto.extraBagPrice, maxExtraBags: dto.maxExtraBags } } },
      { returnDocument: 'after', runValidators: true },
    );
    if (!airline) throw new NotFoundException({ code: 'AIRLINE_NOT_FOUND', message: 'Airline not found' });
    return airline;
  }

  /** FLT-09: replace the refund tiers. Each daysBefore threshold must be unique. */
  async setCancellationPolicy(id: string, dto: SetCancellationPolicyDto): Promise<AirlineDocument> {
    const days = dto.tiers.map((t) => t.daysBefore);
    if (new Set(days).size !== days.length) {
      throw new BadRequestException({
        code: 'DUPLICATE_TIER_THRESHOLD',
        message: 'Each daysBefore threshold must be unique',
        details: [{ field: 'tiers', messages: ['each daysBefore value can be used only once'] }],
      });
    }
    const tiers = [...dto.tiers]
      .sort((a, b) => b.daysBefore - a.daysBefore)
      .map((t) => ({ daysBefore: t.daysBefore, refundPercent: t.refundPercent }));
    const airline = await this.providers.findByIdAndUpdate(
      id,
      { $set: { cancellationPolicy: { tiers, updatedAt: new Date() } } },
      { returnDocument: 'after', runValidators: true },
    );
    if (!airline) throw new NotFoundException({ code: 'AIRLINE_NOT_FOUND', message: 'Airline not found' });
    return airline;
  }

  async setActive(id: string, isActive: boolean, session?: ClientSession): Promise<AirlineDocument> {
    const provider = await this.providers.findByIdAndUpdate(
      id,
      { $set: { isActive } },
      { returnDocument: 'after', runValidators: true, session },
    );
    if (!provider) throw new NotFoundException({ code: 'PROVIDER_NOT_FOUND', message: 'Provider not found' });
    return provider;
  }
}