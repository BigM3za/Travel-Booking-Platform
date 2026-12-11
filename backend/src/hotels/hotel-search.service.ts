// Owner: Member 5. HTL-11, HTL-12 hotel search; HTL-15 available rooms (also on the HTL-02 hotel page);
// ITN-25 hotels for an itinerary city group (reuses the same search).
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import type { AuthUser } from '../common/auth/auth-user';
import { PLATFORM_CURRENCY } from '../common/constants';
import { Paginated } from '../common/dto/paginated.dto';
import { roundMoney } from '../common/money';
import { parseSort } from '../common/pagination';
import { addDays, dateOnlyToUtc, todayIn } from '../common/time';
import { buildCityGroups } from '../itineraries/itinerary-view';
import { Itinerary } from '../itineraries/schemas/itinerary.schema';
import { City } from '../reference-data/schemas/city.schema';
import { Country } from '../reference-data/schemas/country.schema';
import { AvailabilityService, canHost, FreeRoom } from './availability.service';
import { AvailableRoomsQueryDto, HotelSearchFiltersDto, HotelSearchQueryDto } from './dto/search.dto';
import { hotelNotFound } from './hotel-errors';
import { canManageHotel, toDateOnly } from './hotel-views';
import { Hotel } from './schemas/hotel.schema';
import { parseRange } from './stay-dates';

interface Location {
  cityId?: string;
  countryCode?: string;
}

export interface HotelSearchResult {
  _id: string;
  name: string;
  address: string;
  cityId: string;
  countryCode: string;
  starClass: number;
  amenities: string[];
  imageUrl: string | null;
  ratingAvg: number | null;
  ratingCount: number;
  pricePerNight: number;
  nights: number;
  freeRooms: number;
  currency: string;
}

/**
 * HTL-12, A-504: a free room "qualifies" when it can be one of the requested rooms in a combination that fits the
 * guests: its own max occupancy plus the largest (rooms - 1) other free rooms covers the guests. With rooms = 1 that
 * simply means a free room big enough for everyone. Returns the cheapest qualifying price per night.
 */
export function cheapestQualifyingPrice(free: FreeRoom[], guests: number, rooms: number): number | null {
  const bySize = [...free].sort((a, b) => b.maxOccupancy - a.maxOccupancy);
  const topN = bySize.slice(0, rooms);
  const topNSum = topN.reduce((s, r) => s + r.maxOccupancy, 0);
  const topNMinus1Sum = topN.slice(0, rooms - 1).reduce((s, r) => s + r.maxOccupancy, 0);
  let best: number | null = null;
  bySize.forEach((room, index) => {
    // Largest (rooms - 1) others: if this room is among the top N, the others are the rest of the top N.
    const others = index < rooms ? topNSum - room.maxOccupancy : topNMinus1Sum;
    if (room.maxOccupancy + others >= guests && (best === null || room.pricePerNight < best)) best = room.pricePerNight;
  });
  return best;
}

@Injectable()
export class HotelSearchService {
  constructor(
    @InjectModel(Hotel.name) private readonly hotels: Model<Hotel>,
    @InjectModel(City.name) private readonly cities: Model<City>,
    @InjectModel(Country.name) private readonly countries: Model<Country>,
    @InjectModel(Itinerary.name) private readonly itineraries: Model<Itinerary>,
    private readonly availability: AvailabilityService,
  ) {}

  /** HTL-11, HTL-12: GET /api/hotels/search. */
  async search(query: HotelSearchQueryDto): Promise<Paginated<HotelSearchResult>> {
    if (query.cityId && query.countryCode) {
      throw new BadRequestException({
        code: 'ONE_LOCATION_ONLY',
        message: 'Search by cityId or by countryCode, not both',
        details: [{ field: 'countryCode', messages: ['send either cityId or countryCode'] }],
      });
    }
    return this.run({ cityId: query.cityId, countryCode: query.countryCode }, query.checkIn, query.checkOut, query);
  }

  /**
   * ITN-25: hotels for one city group of the caller's itinerary. Check-in is the group's first day, check-out the day
   * after its last day. Someone else's itinerary is a 404, like Member 7's own endpoints.
   */
  async searchForItinerary(itineraryId: string, user: AuthUser, query: HotelSearchFiltersDto & { group: number }) {
    const itinerary = await this.itineraries
      .findOne({ _id: new Types.ObjectId(itineraryId), ownerId: new Types.ObjectId(user.id) })
      .lean();
    if (!itinerary) throw new NotFoundException({ code: 'ITINERARY_NOT_FOUND', message: 'Itinerary not found' });
    const groups = buildCityGroups(
      itinerary.days.map((d) => d.cityId),
      toDateOnly(itinerary.startDate),
    );
    const group = groups[query.group - 1];
    if (!group) {
      throw new BadRequestException({
        code: 'CITY_GROUP_NOT_FOUND',
        message:
          groups.length === 0
            ? 'This itinerary has no days yet, so it has no city groups'
            : `group must be between 1 and ${groups.length}`,
        details: [{ field: 'group', messages: [`this itinerary has ${groups.length} city group(s)`] }],
      });
    }
    const checkIn = group.startDate;
    const checkOut = addDays(group.endDate, 1);
    const page = await this.run({ cityId: group.cityId }, checkIn, checkOut, query);
    return { group: { number: query.group, ...group }, checkIn, checkOut, ...page };
  }

  /**
   * HTL-15 (and HTL-02 with dates): every free room of the hotel for the stay, cheapest first, with the total price.
   * `asManager` lets admins and the hotel moderator use it on a deactivated hotel (no room is free there).
   */
  async availableRooms(hotelId: string, checkIn: string, checkOut: string, viewer?: AuthUser) {
    const { start, end, nights } = parseRange(checkIn, checkOut, ['checkIn', 'checkOut']);
    const hotel = await this.hotels.findById(hotelId).lean();
    if (!hotel || (!hotel.isActive && !canManageHotel(viewer, hotelId))) throw hotelNotFound();
    const city = await this.cities.findById(hotel.cityId).lean();
    this.assertNotPast(start, city);
    const free = await this.availability.findFreeRooms(hotel._id, start, end);
    return {
      hotelId,
      checkIn,
      checkOut,
      nights,
      currency: PLATFORM_CURRENCY,
      rooms: free
        .sort((a, b) => a.pricePerNight - b.pricePerNight || a.name.localeCompare(b.name))
        .map((room) => ({
          _id: String(room._id),
          name: room.name,
          type: room.type,
          beds: room.beds,
          maxOccupancy: room.maxOccupancy,
          pricePerNight: room.pricePerNight,
          totalPrice: roundMoney(room.pricePerNight * nights),
        })),
    };
  }

  /**
   * HTL-15, GEN-05: GET /api/hotels/:id/rooms/available, one page at a time in the shared envelope. The stay fields
   * (hotelId, dates, nights, currency) stay at the top. Sort: pricePerNight (default, cheapest first) or -pricePerNight;
   * equal prices are ordered by room name.
   */
  async availableRoomsPage(hotelId: string, query: AvailableRoomsQueryDto, viewer?: AuthUser) {
    const order = parseSort(query.sort, { allowedSort: ['pricePerNight'], defaultSort: 'pricePerNight' });
    const { rooms, ...stay } = await this.availableRooms(hotelId, query.checkIn, query.checkOut, viewer);
    const direction = order.pricePerNight === -1 ? -1 : 1;
    rooms.sort((a, b) => direction * (a.pricePerNight - b.pricePerNight) || a.name.localeCompare(b.name));
    const { page, limit } = query;
    return {
      ...stay,
      items: rooms.slice((page - 1) * limit, page * limit),
      page,
      limit,
      total: rooms.length,
      totalPages: Math.ceil(rooms.length / limit),
    };
  }

  /** The search itself, shared by HTL-11 and ITN-25. */
  private async run(
    location: Location,
    checkIn: string,
    checkOut: string,
    filters: HotelSearchFiltersDto,
  ): Promise<Paginated<HotelSearchResult>> {
    const sort = parseSort(filters.sort, { allowedSort: ['price', 'rating'], defaultSort: 'price' });
    const { start, end, nights } = parseRange(checkIn, checkOut, ['checkIn', 'checkOut']);
    const rooms = filters.rooms ?? 1;
    if (filters.guests < rooms) {
      throw new BadRequestException({
        code: 'TOO_FEW_GUESTS',
        message: 'Each room needs at least one guest, so guests must be at least the number of rooms',
        details: [{ field: 'guests', messages: ['must be >= rooms'] }],
      });
    }
    if (filters.minPrice !== undefined && filters.maxPrice !== undefined && filters.minPrice > filters.maxPrice) {
      throw new BadRequestException({
        code: 'INVALID_PRICE_RANGE',
        message: 'minPrice must not be greater than maxPrice',
        details: [{ field: 'minPrice', messages: ['must be <= maxPrice'] }],
      });
    }

    const cityIds = await this.citiesOpenFor(location, start);
    const hotelFilter: Record<string, unknown> = { isActive: true, cityId: { $in: cityIds } };
    if (location.countryCode) hotelFilter.countryCode = location.countryCode;
    if (filters.minRating !== undefined) hotelFilter.ratingAvg = { $ne: null, $gte: filters.minRating };
    const hotels = await this.hotels.find(hotelFilter).lean();
    const free = await this.availability.freeRoomsByHotel(
      hotels.map((h) => h._id),
      start,
      end,
    );

    const results: HotelSearchResult[] = [];
    for (const hotel of hotels) {
      const hotelRooms = free.get(String(hotel._id)) ?? [];
      if (!canHost(hotelRooms, filters.guests, rooms)) continue;
      const price = cheapestQualifyingPrice(hotelRooms, filters.guests, rooms)!;
      if (filters.minPrice !== undefined && price < filters.minPrice) continue;
      if (filters.maxPrice !== undefined && price > filters.maxPrice) continue;
      results.push({
        _id: String(hotel._id),
        name: hotel.name,
        address: hotel.address,
        cityId: hotel.cityId,
        countryCode: hotel.countryCode,
        starClass: hotel.starClass,
        amenities: hotel.amenities,
        imageUrl: hotel.images[0]?.url ?? null,
        ratingAvg: hotel.ratingAvg ?? null,
        ratingCount: hotel.ratingCount,
        pricePerNight: price,
        nights,
        freeRooms: hotelRooms.length,
        currency: PLATFORM_CURRENCY,
      });
    }

    const [field, direction] = Object.entries(sort)[0] as [string, 1 | -1];
    results.sort((a, b) => {
      if (field === 'rating') {
        // Unrated hotels last in both directions.
        if (a.ratingAvg === null || b.ratingAvg === null) {
          if (a.ratingAvg !== b.ratingAvg) return a.ratingAvg === null ? 1 : -1;
        } else if (a.ratingAvg !== b.ratingAvg) {
          return (a.ratingAvg - b.ratingAvg) * direction;
        }
        return a.pricePerNight - b.pricePerNight || a._id.localeCompare(b._id);
      }
      return (a.pricePerNight - b.pricePerNight) * direction || a._id.localeCompare(b._id);
    });
    const page = filters.page ?? 1;
    const limit = filters.limit;
    return {
      items: results.slice((page - 1) * limit, page * limit),
      page,
      limit,
      total: results.length,
      totalPages: Math.ceil(results.length / limit),
    };
  }

  /**
   * The searched cities where check-in is not in the past (A-02: "today" in each city's time zone). A city search
   * whose check-in is past there is a 400. A country search is a 400 only if check-in is past in all of its cities;
   * otherwise cities where it is already past are left out (A-504).
   */
  private async citiesOpenFor(location: Location, checkIn: Date): Promise<string[]> {
    let cities: City[];
    if (location.cityId) {
      const city = await this.cities.findById(location.cityId).lean();
      if (!city) throw this.unknownLocation('cityId', location.cityId);
      cities = [city];
    } else {
      if (!(await this.countries.exists({ _id: location.countryCode }))) {
        throw this.unknownLocation('countryCode', location.countryCode!);
      }
      cities = await this.cities.find({ countryCode: location.countryCode }).lean();
      if (cities.length === 0) return [];
    }
    const open = cities.filter((c) => checkIn >= dateOnlyToUtc(todayIn(c.timezone)));
    if (open.length === 0) this.assertNotPast(checkIn, cities[0]);
    return open.map((c) => c._id);
  }

  private assertNotPast(checkIn: Date, city: City | null): void {
    const today = todayIn(city?.timezone ?? 'UTC');
    if (checkIn < dateOnlyToUtc(today)) {
      throw new BadRequestException({
        code: 'CHECK_IN_IN_PAST',
        message: `checkIn can't be in the past (today is ${today} at the hotel)`,
        details: [{ field: 'checkIn', messages: [`must be ${today} or later`] }],
      });
    }
  }

  private unknownLocation(field: string, value: string): BadRequestException {
    return new BadRequestException({
      code: 'INVALID_LOCATION',
      message: `Unknown ${field === 'cityId' ? 'city' : 'country'} "${value}"`,
      details: [{ field, messages: ['not in the reference data'] }],
    });
  }
}
