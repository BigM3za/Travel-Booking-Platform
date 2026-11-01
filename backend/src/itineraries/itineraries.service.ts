// Owner: Member 7. Itineraries and their days: ITN-01, ITN-03, ITN-05, ITN-07, ITN-08, ITN-09, ITN-20.
//
// The whole plan is one MongoDB document (days, activities, budgets and transport costs are embedded),
// so every change below is a single-document save, which MongoDB applies atomically.
// Every private endpoint loads the itinerary with { _id, ownerId } so another user's plan is a 404.
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { AuthUser } from '../common/auth/auth-user';
import { LIMITS } from '../common/constants';
import { Paginated } from '../common/dto/paginated.dto';
import { ListQueryDto } from '../common/dto/list-query.dto';
import { paginate } from '../common/pagination';
import { dateOnlyToUtc } from '../common/time';
import { ReferenceDataService } from '../reference-data/reference-data.service';
import { AddDayDto, CreateItineraryDto, ReorderDayDto, UpdateDayDto, UpdateItineraryDto } from './dto/itinerary.dto';
import { itineraryNotFound } from './itinerary-access';
import { ItineraryView, toItineraryView } from './itinerary-view';
import { Itinerary, ItineraryDocument } from './schemas/itinerary.schema';

@Injectable()
export class ItinerariesService {
  constructor(
    @InjectModel(Itinerary.name) private readonly itineraryModel: Model<Itinerary>,
    private readonly referenceData: ReferenceDataService,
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

    const newDay = {
      _id: new Types.ObjectId(),
      cityId: dto.cityId,
      notes: dto.notes ?? '',
      activities: [],
      budgets: [],
    };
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
    this.findDay(itinerary, dayId); // 404 if the day isn't in this itinerary
    itinerary.set(
      'days',
      itinerary.days.filter((day) => String(day._id) !== dayId),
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

  // ---------- Helpers shared with the other itinerary services ----------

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
