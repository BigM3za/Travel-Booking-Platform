// Owner: Member 7. Itineraries service: ITN-01 to ITN-21.
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, QueryFilter, Types } from 'mongoose';
import { AuthUser } from '../common/auth/auth-user';
import { LIMITS, MAX_IMAGES_PER_ENTITY, PLATFORM_CURRENCY } from '../common/constants';
import { Paginated } from '../common/dto/paginated.dto';
import { ListQueryDto } from '../common/dto/list-query.dto';
import { AccountStatus, BudgetCategory, Role, Visibility } from '../common/enums';
import { roundMoney } from '../common/money';
import { paginate } from '../common/pagination';
import { addDays, dateOnlyToUtc } from '../common/time';
import { ExchangeRatesService } from '../exchange-rates/exchange-rates.service';
import { ReferenceDataService } from '../reference-data/reference-data.service';
import { Country } from '../reference-data/schemas/country.schema';
import { City } from '../reference-data/schemas/city.schema';
import { UploadsService } from '../uploads/uploads.service';
import { User } from '../accounts/schemas/user.schema';
import {
  AddDayDto,
  CreateItineraryDto,
  PublicItinerarySearchQueryDto,
  ReorderDayDto,
  UpdateDayDto,
  UpdateItineraryDto,
} from './dto/itinerary.dto';
import { CreateActivityDto, UpdateActivityDto } from './dto/activity.dto';
import { CreateBudgetEntryDto, UpdateBudgetEntryDto } from './dto/budget.dto';
import { CreateTransportCostDto, UpdateTransportCostDto } from './dto/transport-cost.dto';
import {
  BudgetSummaryDto,
  CityGroupBudgetSummaryDto,
  DayBudgetSummaryDto,
  DayCategoryTotalDto,
  PublicItineraryDetailDto,
  PublicItineraryListItemDto,
} from './dto/itinerary-response.dto';
import { itineraryNotFound } from './itinerary-access';
import { buildCityGroups, ItineraryView, toDateOnly, toItineraryView } from './itinerary-view';
import { Activity, BudgetEntry, Itinerary, ItineraryDocument, TransportCost } from './schemas/itinerary.schema';

function escapeRegex(text: string): string {
  return text.replace(/[-[\]{}()*+?.,\\^$|#\s]/g, '\\$&');
}

@Injectable()
export class ItinerariesService {
  constructor(
    @InjectModel(Itinerary.name) private readonly itineraryModel: Model<Itinerary>,
    @InjectModel(User.name) private readonly userModel: Model<User>,
    @InjectModel(Country.name) private readonly countryModel: Model<Country>,
    @InjectModel(City.name) private readonly cityModel: Model<City>,
    private readonly referenceData: ReferenceDataService,
    private readonly uploads: UploadsService,
    private readonly exchangeRates: ExchangeRatesService,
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

  /** ITN-01: deleting the original never touches clones; they are independent copies (A-31). */
  async remove(user: AuthUser, itineraryId: string): Promise<void> {
    const itinerary = await this.findOwned(itineraryId, user);
    const imageUrls: string[] = [];
    for (const day of itinerary.days) {
      for (const act of day.activities) {
        for (const img of act.images) {
          imageUrls.push(img.url);
        }
      }
    }
    await itinerary.deleteOne();
    await this.cleanupOrphanedImages(imageUrls);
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

    const imageUrls: string[] = [];
    for (const act of day.activities) {
      for (const img of act.images) {
        imageUrls.push(img.url);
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
    await this.cleanupOrphanedImages(imageUrls);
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

    let imageUrls: string[] = [];
    for (const day of itinerary.days) {
      const idx = day.activities.findIndex((a) => String(a._id) === activityId);
      if (idx !== -1) {
        const [act] = day.activities.splice(idx, 1);
        imageUrls = act.images.map((img) => img.url);
        break;
      }
    }

    await itinerary.save();
    await this.cleanupOrphanedImages(imageUrls);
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
    await itinerary.save();
    await this.cleanupOrphanedImages([removed.url]);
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

  // ---------- Budget Summary (ITN-18, ITN-14, ITN-09, A-28, A-29) ----------

  async getBudgetSummary(user: AuthUser, itineraryId: string, requestedCurrency?: string): Promise<BudgetSummaryDto> {
    const itinerary = await this.findOwned(itineraryId, user);

    let targetCurrency: string;
    if (requestedCurrency) {
      this.exchangeRates.assertSupportedCurrency(requestedCurrency, 'currency');
      targetCurrency = requestedCurrency;
    } else {
      const dbUser = await this.userModel.findById(user.id).lean();
      targetCurrency = dbUser?.preferredCurrency ?? PLATFORM_CURRENCY;
    }

    interface UnconvertedItem {
      amount: number;
      currency: string;
      category: string;
      dayIndex: number;
    }

    const items: UnconvertedItem[] = [];

    // 1. Budget entries and activity costs per day
    itinerary.days.forEach((day, dIdx) => {
      day.budgets.forEach((b) => {
        items.push({ amount: b.amount, currency: b.currency, category: b.category, dayIndex: dIdx });
      });
      day.activities.forEach((a) => {
        if (a.cost && a.cost.amount > 0) {
          items.push({
            amount: a.cost.amount,
            currency: a.cost.currency,
            category: BudgetCategory.ACTIVITIES,
            dayIndex: dIdx,
          });
        }
      });
    });

    // 2. Transport costs mapped to their day
    const dayIndexById = new Map(itinerary.days.map((d, idx) => [String(d._id), idx]));
    itinerary.transportCosts.forEach((tc) => {
      const dIdx = dayIndexById.get(String(tc.dayId));
      if (dIdx !== undefined) {
        items.push({
          amount: tc.amount,
          currency: tc.currency,
          category: 'INTERCITY_TRANSPORT',
          dayIndex: dIdx,
        });
      }
    });

    let convertedTotal = 0;
    let rateDate: string | null = null;
    let stale = false;
    const convertedAmounts: number[] = [];

    if (items.length > 0) {
      const conversion = await this.exchangeRates.convertMany(
        items.map((i) => ({ amount: i.amount, currency: i.currency })),
        targetCurrency,
      );
      convertedTotal = conversion.total;
      rateDate = conversion.rateDate;
      stale = conversion.stale;
      conversion.items.forEach((c) => convertedAmounts.push(c.amount));
    }

    // Category totals
    const categories: Record<string, number> = {
      [BudgetCategory.FOOD]: 0,
      [BudgetCategory.ACCOMMODATION]: 0,
      [BudgetCategory.IN_CITY_TRANSPORT]: 0,
      [BudgetCategory.ACTIVITIES]: 0,
      INTERCITY_TRANSPORT: 0,
    };

    items.forEach((item, idx) => {
      const amt = convertedAmounts[idx] ?? 0;
      categories[item.category] = roundMoney((categories[item.category] ?? 0) + amt);
    });

    // Days breakdown
    const startDate = toDateOnly(itinerary.startDate);
    const daySummaries: DayBudgetSummaryDto[] = itinerary.days.map((day, dIdx) => {
      const dayCategories: Record<string, number> = {};
      let dayTotal = 0;

      items.forEach((item, idx) => {
        if (item.dayIndex === dIdx) {
          const amt = convertedAmounts[idx] ?? 0;
          dayTotal = roundMoney(dayTotal + amt);
          dayCategories[item.category] = roundMoney((dayCategories[item.category] ?? 0) + amt);
        }
      });

      const catList: DayCategoryTotalDto[] = Object.entries(dayCategories).map(([category, amount]) => ({
        category,
        amount,
      }));

      return {
        dayNumber: dIdx + 1,
        date: addDays(startDate, dIdx),
        cityId: day.cityId,
        total: dayTotal,
        categories: catList,
      };
    });

    // City groups subtotals (ITN-09)
    const cityGroups = buildCityGroups(
      itinerary.days.map((d) => d.cityId),
      startDate,
    );

    const cityGroupSummaries: CityGroupBudgetSummaryDto[] = cityGroups.map((cg) => {
      let subtotal = 0;
      for (let d = cg.firstDay; d <= cg.lastDay; d++) {
        subtotal = roundMoney(subtotal + (daySummaries[d - 1]?.total ?? 0));
      }
      return {
        cityId: cg.cityId,
        firstDay: cg.firstDay,
        lastDay: cg.lastDay,
        dayCount: cg.dayCount,
        subtotal,
      };
    });

    return {
      itineraryId: String(itinerary._id),
      currency: targetCurrency,
      total: convertedTotal,
      rateDate,
      stale,
      categories,
      days: daySummaries,
      cityGroups: cityGroupSummaries,
    };
  }

  // ---------- Public Search, Detail & Clone (ITN-20, ITN-21, A-31, A-50) ----------

  async searchPublic(query: PublicItinerarySearchQueryDto): Promise<Paginated<PublicItineraryListItemDto>> {
    if (query.minDays !== undefined && query.maxDays !== undefined && query.minDays > query.maxDays) {
      throw new BadRequestException({
        code: 'INVALID_DAY_RANGE',
        message: 'minDays cannot be greater than maxDays',
      });
    }

    const filter: Record<string, unknown> = {
      visibility: Visibility.PUBLIC,
      isHidden: false,
    };

    // A-50: exclude itineraries whose author is DEACTIVATED
    const deactivatedUsers = await this.userModel.find({ status: AccountStatus.DEACTIVATED }, { _id: 1 }).lean();
    if (deactivatedUsers.length > 0) {
      // Existing itineraries can contain string IDs because the original ownerId schema used
      // Types.ObjectId (interpreted as Mixed). Exclude both representations without a data migration.
      filter.ownerId = { $nin: deactivatedUsers.flatMap((u) => [u._id, u._id.toString()]) };
    }

    if (query.country) {
      filter.countries = query.country.toUpperCase();
    }
    if (query.city) {
      filter.cityIds = query.city.toLowerCase();
    }
    if (query.minDays || query.maxDays) {
      const dayFilter: Record<string, number> = {};
      if (query.minDays) dayFilter.$gte = query.minDays;
      if (query.maxDays) dayFilter.$lte = query.maxDays;
      filter.dayCount = dayFilter;
    }
    if (query.q) {
      const q = query.q.trim();
      if (q) {
        const escaped = escapeRegex(q);
        const qRegex = new RegExp(escaped, 'i');

        const [matchingCountries, matchingCities] = await Promise.all([
          this.countryModel.find({ $or: [{ name: qRegex }, { code: qRegex }] }, { code: 1 }).lean(),
          this.cityModel.find({ $or: [{ name: qRegex }, { cityId: qRegex }] }, { cityId: 1 }).lean(),
        ]);

        const countryCodes = matchingCountries.map((c) => c.code);
        const cityIds = matchingCities.map((c) => c.cityId);

        const orConditions: QueryFilter<Itinerary>[] = [
          { title: { $regex: escaped, $options: 'i' } },
        ];
        if (countryCodes.length > 0) {
          orConditions.push({ countries: { $in: countryCodes } });
        }
        if (cityIds.length > 0) {
          orConditions.push({ cityIds: { $in: cityIds } });
        }
        filter.$or = orConditions;
      }
    }

    const pageResult = await paginate(this.itineraryModel, filter, query, {
      allowedSort: ['dayCount', 'createdAt', 'updatedAt', 'title'],
      defaultSort: '-updatedAt',
    });

    const ownerIds = [...new Set(pageResult.items.map((it) => String((it as unknown as { ownerId: unknown }).ownerId)))];
    const authors = await this.userModel.find({ _id: { $in: ownerIds } }, { name: 1 }).lean();
    const authorMap = new Map(authors.map((a) => [String(a._id), a.name]));

    const items: PublicItineraryListItemDto[] = pageResult.items.map((it) => {
      const itObj = it as unknown as {
        _id: unknown;
        ownerId: unknown;
        title: string;
        countries: string[];
        startDate: Date;
        dayCount: number;
        cityIds: string[];
        updatedAt: Date;
      };
      return {
        _id: String(itObj._id),
        title: itObj.title,
        countries: itObj.countries,
        startDate: toDateOnly(itObj.startDate),
        dayCount: itObj.dayCount,
        cityIds: itObj.cityIds,
        author: {
          id: String(itObj.ownerId),
          name: authorMap.get(String(itObj.ownerId)) ?? 'Traveller',
        },
        updatedAt: itObj.updatedAt,
      };
    });

    return {
      items,
      page: pageResult.page,
      limit: pageResult.limit,
      total: pageResult.total,
      totalPages: pageResult.totalPages,
    };
  }

  async getPublic(itineraryId: string, currentUser?: AuthUser): Promise<PublicItineraryDetailDto> {
    const itinerary = await this.itineraryModel.findById(itineraryId);
    if (!itinerary) throw itineraryNotFound();

    const isOwner = currentUser && String(itinerary.ownerId) === currentUser.id;
    const isAdmin = currentUser && currentUser.role === Role.ADMIN;

    if (!isOwner && !isAdmin) {
      if (itinerary.visibility !== Visibility.PUBLIC || itinerary.isHidden) {
        throw itineraryNotFound();
      }
      // Check author deactivated status (A-50)
      const author = await this.userModel.findById(itinerary.ownerId, { status: 1 }).lean();
      if (!author || author.status === AccountStatus.DEACTIVATED) {
        throw itineraryNotFound();
      }
    }

    const authorDoc = await this.userModel.findById(itinerary.ownerId, { name: 1 }).lean();
    const authorDto = {
      id: String(itinerary.ownerId),
      name: authorDoc?.name ?? 'Traveller',
    };

    return {
      ...toItineraryView(itinerary),
      author: authorDto,
    };
  }

  async clone(user: AuthUser, itineraryId: string): Promise<ItineraryView> {
    const source = await this.itineraryModel.findById(itineraryId);
    if (!source) throw itineraryNotFound();

    const isOwner = String(source.ownerId) === user.id;

    if (!isOwner) {
      if (source.visibility !== Visibility.PUBLIC || source.isHidden) {
        throw itineraryNotFound();
      }
      const sourceAuthor = await this.userModel.findById(source.ownerId, { status: 1 }).lean();
      if (!sourceAuthor || sourceAuthor.status === AccountStatus.DEACTIVATED) {
        throw itineraryNotFound();
      }
    }

    const authorDoc = await this.userModel.findById(source.ownerId, { name: 1 }).lean();
    const authorName = authorDoc?.name ?? 'Traveller';

    // Deep copy with fresh ObjectIds (A-31)
    const dayIdMap = new Map<string, Types.ObjectId>();
    const clonedDays = source.days.map((day) => {
      const newDayId = new Types.ObjectId();
      dayIdMap.set(String(day._id), newDayId);

      const clonedActivities = day.activities.map((act) => ({
        _id: new Types.ObjectId(),
        name: act.name,
        description: act.description,
        time: act.time,
        cost: act.cost ? { amount: act.cost.amount, currency: act.cost.currency } : undefined,
        images: act.images.map((img) => ({
          _id: new Types.ObjectId(),
          url: img.url,
          mimeType: img.mimeType,
          sizeBytes: img.sizeBytes,
          originalName: img.originalName,
          uploadedAt: new Date(),
        })),
      }));

      const clonedBudgets = day.budgets.map((b) => ({
        _id: new Types.ObjectId(),
        category: b.category,
        amount: b.amount,
        currency: b.currency,
        description: b.description,
      }));

      return {
        _id: newDayId,
        cityId: day.cityId,
        notes: day.notes,
        activities: clonedActivities,
        budgets: clonedBudgets,
      };
    });

    const clonedTransportCosts = source.transportCosts.map((tc) => ({
      _id: new Types.ObjectId(),
      mode: tc.mode,
      fromCityId: tc.fromCityId,
      toCityId: tc.toCityId,
      amount: tc.amount,
      currency: tc.currency,
      dayId: dayIdMap.get(String(tc.dayId)) ?? new Types.ObjectId(),
    }));

    const clone = await this.itineraryModel.create({
      ownerId: user.id,
      title: source.title,
      countries: [...source.countries],
      startDate: source.startDate,
      visibility: Visibility.PRIVATE, // Clones are private by default (ITN-21)
      isHidden: false,
      days: clonedDays,
      transportCosts: clonedTransportCosts,
      clonedFrom: {
        itineraryId: source._id,
        authorId: source.ownerId,
        authorName,
        title: source.title,
      },
    });

    return toItineraryView(clone);
  }

  // ---------- Content Moderation Hook (docs/contracts/content-moderation.md, GEN-10) ----------

  async setHidden(itineraryId: string, hidden: boolean): Promise<boolean> {
    const res = await this.itineraryModel.updateOne(
      { _id: itineraryId, isHidden: !hidden },
      { $set: { isHidden: hidden } },
    );
    if (res.modifiedCount === 1) return true;
    if (!(await this.itineraryModel.exists({ _id: itineraryId }))) throw itineraryNotFound();
    return false;
  }

  async deleteByAdmin(itineraryId: string): Promise<void> {
    const itinerary = await this.itineraryModel.findById(itineraryId);
    if (!itinerary) throw itineraryNotFound();
    const imageUrls: string[] = [];
    for (const day of itinerary.days) {
      for (const act of day.activities) {
        for (const img of act.images) {
          imageUrls.push(img.url);
        }
      }
    }
    await itinerary.deleteOne();
    await this.cleanupOrphanedImages(imageUrls);
  }

  /**
   * Removes image files from disk only when no other itinerary references their URL (A-31).
   * Cloned itineraries share the original image file until the last reference is removed.
   */
  private async cleanupOrphanedImages(urls: string[]): Promise<void> {
    for (const url of urls) {
      const count = await this.itineraryModel.countDocuments({ 'days.activities.images.url': url });
      if (count === 0) {
        await this.uploads.deleteImageFile(url).catch(() => undefined);
      }
    }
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
