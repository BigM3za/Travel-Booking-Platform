// Owner: Member 7. Itineraries service: ITN-01 to ITN-21.
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { AuthUser } from '../common/auth/auth-user';
import { LIMITS, MAX_IMAGES_PER_ENTITY } from '../common/constants';
import { Paginated } from '../common/dto/paginated.dto';
import { ListQueryDto } from '../common/dto/list-query.dto';
import { paginate } from '../common/pagination';
import { dateOnlyToUtc } from '../common/time';
import { ReferenceDataService } from '../reference-data/reference-data.service';
import { UploadsService } from '../uploads/uploads.service';
import {
  AddDayDto,
  CreateItineraryDto,
  ReorderDayDto,
  UpdateDayDto,
  UpdateItineraryDto,
} from './dto/itinerary.dto';
import { CreateActivityDto, UpdateActivityDto } from './dto/activity.dto';
import { CreateBudgetEntryDto, UpdateBudgetEntryDto } from './dto/budget.dto';
import { CreateTransportCostDto, UpdateTransportCostDto } from './dto/transport-cost.dto';
import { itineraryNotFound } from './itinerary-access';
import { ItineraryView, toItineraryView } from './itinerary-view';
import { Activity, BudgetEntry, Itinerary, ItineraryDocument, TransportCost } from './schemas/itinerary.schema';

@Injectable()
export class ItinerariesService {
  constructor(
    @InjectModel(Itinerary.name) private readonly itineraryModel: Model<Itinerary>,
    private readonly referenceData: ReferenceDataService,
    private readonly uploads: UploadsService,
  ) {}

  // ---------- Loading with the ownership check ----------

  /** The caller's own itinerary, or 404 (also when it belongs to someone else, ACC-11). */
  async findOwned(itineraryId: string, user: AuthUser): Promise<ItineraryDocument> {
    const itinerary = await this.itineraryModel.findOne({ _id: itineraryId, ownerId: user.id });
    if (!itinerary) throw itineraryNotFound();
    return itinerary;
  }

  // ---------- Itineraries (ITN-01, ITN-03, ITN-20) ----------

  async create(user: AuthUser, dto: CreateItineraryDto): Promise<ItineraryView> {
    await this.assertCountriesExist(dto.countries);
    const itinerary = await this.itineraryModel.create({
      ownerId: user.id,
      title: dto.title,
      countries: dto.countries,
      startDate: dateOnlyToUtc(dto.startDate),
      visibility: dto.visibility, // undefined -> the schema default, PRIVATE
    });
    return toItineraryView(itinerary);
  }

  /** ITN-03: my itineraries, most recently updated first. Days are left out of the list. */
  listMine(user: AuthUser, query: ListQueryDto): Promise<Paginated<Itinerary>> {
    return paginate(this.itineraryModel, { ownerId: user.id }, query, {
      allowedSort: ['updatedAt', 'createdAt', 'title', 'startDate'],
      defaultSort: '-updatedAt',
      projection: { days: 0, transportCosts: 0, __v: 0 },
    });
  }

  async getMine(user: AuthUser, itineraryId: string): Promise<ItineraryView> {
    return toItineraryView(await this.findOwned(itineraryId, user));
  }

  /** ITN-01 edit, ITN-20 visibility. Changing startDate moves every day's date with it (A-44). */
  async update(user: AuthUser, itineraryId: string, dto: UpdateItineraryDto): Promise<ItineraryView> {
    const itinerary = await this.findOwned(itineraryId, user);
    if (dto.countries !== undefined) {
      await this.assertCountriesExist(dto.countries);
      itinerary.countries = dto.countries;
    }
    if (dto.title !== undefined) itinerary.title = dto.title;
    if (dto.startDate !== undefined) itinerary.startDate = dateOnlyToUtc(dto.startDate);
    if (dto.visibility !== undefined) itinerary.visibility = dto.visibility;
    await itinerary.save();
    return toItineraryView(itinerary);
  }

  /** ITN-01: deleting the original never touches clones; they are independent copies. */
  async remove(user: AuthUser, itineraryId: string): Promise<void> {
    const itinerary = await this.findOwned(itineraryId, user);
    // Clean up uploaded images for all activities
    for (const day of itinerary.days) {
      for (const act of day.activities) {
        for (const img of act.images) {
          await this.uploads.deleteImageFile(img.url).catch(() => undefined);
        }
      }
    }
    await itinerary.deleteOne();
  }

  // ---------- Days (ITN-05, ITN-07, ITN-08, ITN-09) ----------

  /** ITN-05: add a day at the end, or at `position` (1 = first). At most 60 days. */
  async addDay(user: AuthUser, itineraryId: string, dto: AddDayDto): Promise<ItineraryView> {
    const itinerary = await this.findOwned(itineraryId, user);
    if (itinerary.days.length >= LIMITS.itineraryMaxDays) {
      throw new ConflictException({
        code: 'DAY_LIMIT_REACHED',
        message: `An itinerary has at most ${LIMITS.itineraryMaxDays} days (ITN-05)`,
      });
    }
    const position = dto.position ?? itinerary.days.length + 1;
    this.assertPosition(position, itinerary.days.length + 1);
    await this.assertCityExists(dto.cityId, 'cityId');

    const newDay = { _id: new Types.ObjectId(), cityId: dto.cityId, notes: dto.notes ?? '', activities: [], budgets: [] };
    const days = [...itinerary.days];
    days.splice(position - 1, 0, newDay as (typeof days)[number]);
    itinerary.set('days', days);
    await itinerary.save();
    return toItineraryView(itinerary);
  }

  /** ITN-05: change a day's city or notes. */
  async updateDay(user: AuthUser, itineraryId: string, dayId: string, dto: UpdateDayDto): Promise<ItineraryView> {
    const itinerary = await this.findOwned(itineraryId, user);
    const day = this.findDay(itinerary, dayId);
    if (dto.cityId !== undefined) {
      await this.assertCityExists(dto.cityId, 'cityId');
      day.cityId = dto.cityId;
    }
    if (dto.notes !== undefined) day.notes = dto.notes;
    await itinerary.save();
    return toItineraryView(itinerary);
  }

  /**
   * ITN-07: delete a day with its activities and budget entries, and the transport costs that belong
   * to it (A-47). The remaining days renumber themselves because numbers come from positions (A-44).
   */
  async removeDay(user: AuthUser, itineraryId: string, dayId: string): Promise<ItineraryView> {
    const itinerary = await this.findOwned(itineraryId, user);
    const day = this.findDay(itinerary, dayId);

    // Clean up images of deleted day's activities
    for (const act of day.activities) {
      for (const img of act.images) {
        await this.uploads.deleteImageFile(img.url).catch(() => undefined);
      }
    }

    itinerary.set(
      'days',
      itinerary.days.filter((d) => String(d._id) !== dayId),
    );
    itinerary.set(
      'transportCosts',
      itinerary.transportCosts.filter((cost) => String(cost.dayId) !== dayId),
    );
    await itinerary.save();
    return toItineraryView(itinerary);
  }

  /** ITN-08: move one day to a new position; numbers, dates and city groups follow (A-44). */
  async reorderDay(user: AuthUser, itineraryId: string, dto: ReorderDayDto): Promise<ItineraryView> {
    const itinerary = await this.findOwned(itineraryId, user);
    const from = itinerary.days.findIndex((day) => String(day._id) === dto.dayId);
    if (from === -1) throw this.dayNotFound();
    this.assertPosition(dto.position, itinerary.days.length);

    const days = [...itinerary.days];
    const [moved] = days.splice(from, 1);
    days.splice(dto.position - 1, 0, moved);
    itinerary.set('days', days);
    await itinerary.save();
    return toItineraryView(itinerary);
  }

  // ---------- Activities (ITN-10, ITN-12, GEN-08) ----------

  async addActivity(user: AuthUser, itineraryId: string, dayId: string, dto: CreateActivityDto): Promise<ItineraryView> {
    const itinerary = await this.findOwned(itineraryId, user);
    const day = this.findDay(itinerary, dayId);

    const newActivity = {
      _id: new Types.ObjectId(),
      name: dto.name,
      description: dto.description ?? '',
      time: dto.time,
      cost: dto.cost ? { amount: dto.cost.amount, currency: dto.cost.currency } : undefined,
      images: [],
    };

    day.activities.push(newActivity as unknown as Activity);
    await itinerary.save();
    return toItineraryView(itinerary);
  }

  async updateActivity(user: AuthUser, activityId: string, dto: UpdateActivityDto): Promise<ItineraryView> {
    const itinerary = await this.itineraryModel.findOne({ 'days.activities._id': activityId, ownerId: user.id });
    if (!itinerary) throw new NotFoundException({ code: 'ACTIVITY_NOT_FOUND', message: 'Activity not found' });

    let activity: Activity | undefined;
    for (const day of itinerary.days) {
      activity = day.activities.find((a) => String(a._id) === activityId);
      if (activity) break;
    }
    if (!activity) throw new NotFoundException({ code: 'ACTIVITY_NOT_FOUND', message: 'Activity not found' });

    if (dto.name !== undefined) activity.name = dto.name;
    if (dto.description !== undefined) activity.description = dto.description;
    if (dto.time !== undefined) activity.time = dto.time;
    if (dto.cost !== undefined) {
      activity.cost = dto.cost ? { amount: dto.cost.amount, currency: dto.cost.currency } : undefined;
    }

    await itinerary.save();
    return toItineraryView(itinerary);
  }

  async removeActivity(user: AuthUser, activityId: string): Promise<ItineraryView> {
    const itinerary = await this.itineraryModel.findOne({ 'days.activities._id': activityId, ownerId: user.id });
    if (!itinerary) throw new NotFoundException({ code: 'ACTIVITY_NOT_FOUND', message: 'Activity not found' });

    for (const day of itinerary.days) {
      const idx = day.activities.findIndex((a) => String(a._id) === activityId);
      if (idx !== -1) {
        const [act] = day.activities.splice(idx, 1);
        for (const img of act.images) {
          await this.uploads.deleteImageFile(img.url).catch(() => undefined);
        }
        break;
      }
    }

    await itinerary.save();
    return toItineraryView(itinerary);
  }

  async addActivityImage(user: AuthUser, activityId: string, file?: Express.Multer.File): Promise<ItineraryView> {
    const itinerary = await this.itineraryModel.findOne({ 'days.activities._id': activityId, ownerId: user.id });
    if (!itinerary) throw new NotFoundException({ code: 'ACTIVITY_NOT_FOUND', message: 'Activity not found' });

    let activity: Activity | undefined;
    for (const day of itinerary.days) {
      activity = day.activities.find((a) => String(a._id) === activityId);
      if (activity) break;
    }
    if (!activity) throw new NotFoundException({ code: 'ACTIVITY_NOT_FOUND', message: 'Activity not found' });

    this.uploads.assertImageCapacity(activity.images.length, MAX_IMAGES_PER_ENTITY, 'activity');
    const stored = await this.uploads.saveImage(file);
    activity.images.push({
      _id: new Types.ObjectId(),
      url: stored.url,
      mimeType: stored.mimeType,
      sizeBytes: stored.sizeBytes,
      originalName: stored.originalName,
      uploadedAt: new Date(),
    });

    await itinerary.save();
    return toItineraryView(itinerary);
  }

  async removeActivityImage(user: AuthUser, activityId: string, imageId: string): Promise<ItineraryView> {
    const itinerary = await this.itineraryModel.findOne({ 'days.activities._id': activityId, ownerId: user.id });
    if (!itinerary) throw new NotFoundException({ code: 'ACTIVITY_NOT_FOUND', message: 'Activity not found' });

    let activity: Activity | undefined;
    for (const day of itinerary.days) {
      activity = day.activities.find((a) => String(a._id) === activityId);
      if (activity) break;
    }
    if (!activity) throw new NotFoundException({ code: 'ACTIVITY_NOT_FOUND', message: 'Activity not found' });

    const imgIdx = activity.images.findIndex((img) => String(img._id) === imageId);
    if (imgIdx === -1) throw new NotFoundException({ code: 'IMAGE_NOT_FOUND', message: 'Image not found' });

    const [removed] = activity.images.splice(imgIdx, 1);
    await this.uploads.deleteImageFile(removed.url).catch(() => undefined);

    await itinerary.save();
    return toItineraryView(itinerary);
  }

  // ---------- Budgets (ITN-14) ----------

  async addBudget(user: AuthUser, itineraryId: string, dayId: string, dto: CreateBudgetEntryDto): Promise<ItineraryView> {
    const itinerary = await this.findOwned(itineraryId, user);
    const day = this.findDay(itinerary, dayId);

    const newBudget = {
      _id: new Types.ObjectId(),
      category: dto.category,
      amount: dto.amount,
      currency: dto.currency,
      description: dto.description ?? '',
    };

    day.budgets.push(newBudget as unknown as BudgetEntry);
    await itinerary.save();
    return toItineraryView(itinerary);
  }

  async updateBudget(user: AuthUser, budgetId: string, dto: UpdateBudgetEntryDto): Promise<ItineraryView> {
    const itinerary = await this.itineraryModel.findOne({ 'days.budgets._id': budgetId, ownerId: user.id });
    if (!itinerary) throw new NotFoundException({ code: 'BUDGET_NOT_FOUND', message: 'Budget entry not found' });

    let budget: BudgetEntry | undefined;
    for (const day of itinerary.days) {
      budget = day.budgets.find((b) => String(b._id) === budgetId);
      if (budget) break;
    }
    if (!budget) throw new NotFoundException({ code: 'BUDGET_NOT_FOUND', message: 'Budget entry not found' });

    if (dto.category !== undefined) budget.category = dto.category;
    if (dto.amount !== undefined) budget.amount = dto.amount;
    if (dto.currency !== undefined) budget.currency = dto.currency;
    if (dto.description !== undefined) budget.description = dto.description;

    await itinerary.save();
    return toItineraryView(itinerary);
  }

  async removeBudget(user: AuthUser, budgetId: string): Promise<ItineraryView> {
    const itinerary = await this.itineraryModel.findOne({ 'days.budgets._id': budgetId, ownerId: user.id });
    if (!itinerary) throw new NotFoundException({ code: 'BUDGET_NOT_FOUND', message: 'Budget entry not found' });

    for (const day of itinerary.days) {
      const idx = day.budgets.findIndex((b) => String(b._id) === budgetId);
      if (idx !== -1) {
        day.budgets.splice(idx, 1);
        break;
      }
    }

    await itinerary.save();
    return toItineraryView(itinerary);
  }

  // ---------- Transport Costs (ITN-16, A-47) ----------

  async addTransportCost(user: AuthUser, itineraryId: string, dto: CreateTransportCostDto): Promise<ItineraryView> {
    const itinerary = await this.findOwned(itineraryId, user);
    this.findDay(itinerary, dto.dayId); // validates day belongs to this itinerary (A-47)
    await this.assertCityExists(dto.fromCityId, 'fromCityId');
    await this.assertCityExists(dto.toCityId, 'toCityId');

    const newCost = {
      _id: new Types.ObjectId(),
      mode: dto.mode,
      fromCityId: dto.fromCityId,
      toCityId: dto.toCityId,
      amount: dto.amount,
      currency: dto.currency,
      dayId: new Types.ObjectId(dto.dayId),
    };

    itinerary.transportCosts.push(newCost as unknown as TransportCost);
    await itinerary.save();
    return toItineraryView(itinerary);
  }

  async updateTransportCost(user: AuthUser, costId: string, dto: UpdateTransportCostDto): Promise<ItineraryView> {
    const itinerary = await this.itineraryModel.findOne({ 'transportCosts._id': costId, ownerId: user.id });
    if (!itinerary) throw new NotFoundException({ code: 'TRANSPORT_COST_NOT_FOUND', message: 'Transport cost not found' });

    const cost = itinerary.transportCosts.find((c) => String(c._id) === costId);
    if (!cost) throw new NotFoundException({ code: 'TRANSPORT_COST_NOT_FOUND', message: 'Transport cost not found' });

    if (dto.dayId !== undefined) {
      this.findDay(itinerary, dto.dayId);
      cost.dayId = new Types.ObjectId(dto.dayId);
    }
    if (dto.fromCityId !== undefined) {
      await this.assertCityExists(dto.fromCityId, 'fromCityId');
      cost.fromCityId = dto.fromCityId;
    }
    if (dto.toCityId !== undefined) {
      await this.assertCityExists(dto.toCityId, 'toCityId');
      cost.toCityId = dto.toCityId;
    }
    if (dto.mode !== undefined) cost.mode = dto.mode;
    if (dto.amount !== undefined) cost.amount = dto.amount;
    if (dto.currency !== undefined) cost.currency = dto.currency;

    await itinerary.save();
    return toItineraryView(itinerary);
  }

  async removeTransportCost(user: AuthUser, costId: string): Promise<ItineraryView> {
    const itinerary = await this.itineraryModel.findOne({ 'transportCosts._id': costId, ownerId: user.id });
    if (!itinerary) throw new NotFoundException({ code: 'TRANSPORT_COST_NOT_FOUND', message: 'Transport cost not found' });

    itinerary.set(
      'transportCosts',
      itinerary.transportCosts.filter((c) => String(c._id) !== costId),
    );
    await itinerary.save();
    return toItineraryView(itinerary);
  }

  // ---------- Helpers ----------

  findDay(itinerary: ItineraryDocument, dayId: string) {
    const day = itinerary.days.find((d) => String(d._id) === dayId);
    if (!day) throw this.dayNotFound();
    return day;
  }

  async assertCityExists(cityId: string, field: string): Promise<void> {
    if (!(await this.referenceData.cityExists(cityId))) {
      throw new BadRequestException({
        code: 'UNKNOWN_CITY',
        message: `Unknown city "${cityId}". Pick one from GET /api/cities.`,
        details: [{ field, messages: ['must be a city ID from GET /api/cities'] }],
      });
    }
  }

  private async assertCountriesExist(codes: string[]): Promise<void> {
    for (const code of codes) {
      if (!(await this.referenceData.countryExists(code))) {
        throw new BadRequestException({
          code: 'UNKNOWN_COUNTRY',
          message: `Unknown country "${code}". Pick one from GET /api/countries.`,
          details: [{ field: 'countries', messages: ['each value must be a country code from GET /api/countries'] }],
        });
      }
    }
  }

  private assertPosition(position: number, max: number): void {
    if (position > max) {
      throw new BadRequestException({
        code: 'INVALID_POSITION',
        message: `Position must be between 1 and ${max}`,
        details: [{ field: 'position', messages: [`must not be greater than ${max}`] }],
      });
    }
  }

  private dayNotFound() {
    return new NotFoundException({ code: 'DAY_NOT_FOUND', message: 'Day not found in this itinerary' });
  }
}
