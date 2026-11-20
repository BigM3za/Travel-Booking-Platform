// Owner: Member 7 (written by Member 1 as Team Leader on deadline day, A-62). GEN-09, GEN-10, A-32, A-50:
// the ITINERARY handler of docs/contracts/content-moderation.md §3.
//
// Registration works like Member 5's ReviewModeration: ModerationModule imports AccountsModule, so importing
// ModerationModule here could form a module cycle. Instead the handler finds the registry once at startup with
// ModuleRef (strict: false looks in every module). Every provider exists before onModuleInit runs.
import { Injectable, OnModuleInit } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, Model, Types } from 'mongoose';
import { User } from '../accounts/schemas/user.schema';
import { AccountStatus, ContentType, Visibility } from '../common/enums';
import { ModeratableContentService, ModerationRegistry } from '../moderation/moderatable-content';
import { ItinerariesService } from './itineraries.service';
import { itineraryNotFound } from './itinerary-access';
import { Itinerary } from './schemas/itinerary.schema';

@Injectable()
export class ItineraryModeration implements ModeratableContentService, OnModuleInit {
  readonly contentType = ContentType.ITINERARY;

  constructor(
    @InjectModel(Itinerary.name) private readonly itineraries: Model<Itinerary>,
    @InjectModel(User.name) private readonly users: Model<User>,
    private readonly service: ItinerariesService,
    private readonly moduleRef: ModuleRef,
  ) {}

  onModuleInit(): void {
    this.moduleRef.get(ModerationRegistry, { strict: false }).register(this);
  }

  /**
   * An itinerary can be reported when the reporter can see it: its owner always can (Member 8 then refuses own
   * content), anyone else only if it is Public, not hidden (GEN-10) and its author is not deactivated (A-50).
   * A Private itinerary looks missing to others, as in GET /api/itineraries/public/:id.
   */
  async isReportable(id: string, userId: string): Promise<boolean> {
    if (!isValidObjectId(id)) return false;
    const it = await this.itineraries.findById(id, { ownerId: 1, visibility: 1, isHidden: 1 }).lean();
    if (!it) return false;
    if (String(it.ownerId) === userId) return true;
    if (it.visibility !== Visibility.PUBLIC || it.isHidden) return false;
    const author = await this.users.findById(it.ownerId, { status: 1 }).lean();
    return !!author && author.status !== AccountStatus.DEACTIVATED;
  }

  async getAuthorId(id: string): Promise<string | null> {
    if (!isValidObjectId(id)) return null;
    const it = await this.itineraries.findById(id, { ownerId: 1 }).lean();
    return it ? String(it.ownerId) : null;
  }

  /** Conditional update, so that when two admins act at once exactly one gets true (contract §3). 404 if missing. */
  async setHidden(id: string, hidden: boolean): Promise<boolean> {
    if (!isValidObjectId(id)) throw itineraryNotFound();
    const changed = await this.itineraries.updateOne(
      { _id: new Types.ObjectId(id), isHidden: !hidden },
      { $set: { isHidden: hidden } },
    );
    if (changed.modifiedCount === 1) return true;
    if (!(await this.itineraries.exists({ _id: new Types.ObjectId(id) }))) throw itineraryNotFound();
    return false;
  }

  /** Contract §3 cleanup for ITINERARY: delete the document; clones are independent copies (ITN-21). */
  async deleteByAdmin(id: string): Promise<void> {
    if (!isValidObjectId(id)) throw itineraryNotFound();
    await this.service.deleteByAdmin(id);
  }

  /** Shown to admins in the report list. */
  async preview(id: string): Promise<string | null> {
    if (!isValidObjectId(id)) return null;
    const it = await this.itineraries.findById(id, { title: 1, dayCount: 1 }).lean();
    if (!it) return null;
    return `${it.title} (${it.dayCount ?? 0} days)`;
  }
}
