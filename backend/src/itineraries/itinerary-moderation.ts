// Owner: Member 7. GEN-09 and GEN-10: ITINERARY moderation handler (content-moderation.md §3 and §5).
import { Injectable, OnModuleInit } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, Model } from 'mongoose';
import { User } from '../accounts/schemas/user.schema';
import { AccountStatus, ContentType, Visibility } from '../common/enums';
import { ModeratableContentService, ModerationRegistry } from '../moderation/moderatable-content';
import { ItinerariesService } from './itineraries.service';
import { Itinerary } from './schemas/itinerary.schema';

@Injectable()
export class ItineraryModeration implements ModeratableContentService, OnModuleInit {
  readonly contentType = ContentType.ITINERARY;

  constructor(
    @InjectModel(Itinerary.name) private readonly itineraryModel: Model<Itinerary>,
    @InjectModel(User.name) private readonly userModel: Model<User>,
    private readonly itineraries: ItinerariesService,
    private readonly moduleRef: ModuleRef,
  ) {}

  onModuleInit(): void {
    // Follow ReviewModeration's registration pattern to avoid coupling this handler to the registry's module.
    this.moduleRef.get(ModerationRegistry, { strict: false }).register(this);
  }

  /** A report is allowed only when this user can see the itinerary; ReportsService rejects its author. */
  async isReportable(id: string, userId: string): Promise<boolean> {
    if (!isValidObjectId(id)) return false;
    const itinerary = await this.itineraryModel.findById(id, { ownerId: 1, visibility: 1, isHidden: 1 }).lean();
    if (!itinerary) return false;
    if (String(itinerary.ownerId) === userId) return true;
    if (itinerary.visibility !== Visibility.PUBLIC || itinerary.isHidden) return false;

    const owner = await this.userModel.findById(itinerary.ownerId, { status: 1 }).lean();
    return !!owner && owner.status !== AccountStatus.DEACTIVATED;
  }

  async getAuthorId(id: string): Promise<string | null> {
    if (!isValidObjectId(id)) return null;
    const itinerary = await this.itineraryModel.findById(id, { ownerId: 1 }).lean();
    return itinerary ? String(itinerary.ownerId) : null;
  }

  /** ItinerariesService uses a conditional update and distinguishes no-op from missing content. */
  setHidden(id: string, hidden: boolean): Promise<boolean> {
    return this.itineraries.setHidden(id, hidden);
  }

  /** The owner service removes only this itinerary and cleans up images no longer used by its clones. */
  deleteByAdmin(id: string): Promise<void> {
    return this.itineraries.deleteByAdmin(id);
  }

  async preview(id: string): Promise<string | null> {
    if (!isValidObjectId(id)) return null;
    const itinerary = await this.itineraryModel.findById(id, { title: 1 }).lean();
    return itinerary?.title ?? null;
  }
}
