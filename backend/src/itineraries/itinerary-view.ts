// Owner: Member 7. ITN-03, ITN-05, ITN-08, ITN-09, A-44.
//
// Day numbers, day dates and city groups are never stored. They are worked out here, every time an
// itinerary is read, from the order of the days array:
//   day N        = days[N - 1]
//   date of day N = startDate + (N - 1) days
//   city group   = a run of consecutive days with the same city
// So adding, deleting or moving a day can never leave a stale number, date or group behind.
import { addDays } from '../common/time';
import { Itinerary, ItineraryDay, TransportCost } from './schemas/itinerary.schema';

/** "YYYY-MM-DD" of a stored calendar date (UTC midnight). */
export function toDateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** ITN-09: consecutive days in the same city, e.g. Cairo days 1-3, then Paris days 4-5. */
export interface CityGroup {
  cityId: string;
  firstDay: number;
  lastDay: number;
  dayCount: number;
  startDate: string;
  endDate: string;
}

export function buildCityGroups(cityIds: string[], startDate: string): CityGroup[] {
  const groups: CityGroup[] = [];
  cityIds.forEach((cityId, index) => {
    const dayNumber = index + 1;
    const date = addDays(startDate, index);
    const current = groups[groups.length - 1];
    if (current && current.cityId === cityId) {
      current.lastDay = dayNumber;
      current.dayCount += 1;
      current.endDate = date;
    } else {
      groups.push({ cityId, firstDay: dayNumber, lastDay: dayNumber, dayCount: 1, startDate: date, endDate: date });
    }
  });
  return groups;
}

/** The full itinerary as the API returns it: the stored fields plus the derived numbers, dates and groups. */
export function toItineraryView(itinerary: Itinerary & { _id: unknown }) {
  const startDate = toDateOnly(itinerary.startDate);
  const dayNumberById = new Map(itinerary.days.map((day, index) => [String(day._id), index + 1]));

  return {
    _id: String(itinerary._id),
    ownerId: String(itinerary.ownerId),
    title: itinerary.title,
    countries: itinerary.countries,
    startDate,
    endDate: itinerary.days.length > 0 ? addDays(startDate, itinerary.days.length - 1) : null,
    visibility: itinerary.visibility,
    isHidden: itinerary.isHidden,
    dayCount: itinerary.days.length,
    clonedFrom: itinerary.clonedFrom
      ? {
          itineraryId: String(itinerary.clonedFrom.itineraryId),
          authorId: String(itinerary.clonedFrom.authorId),
          authorName: itinerary.clonedFrom.authorName,
          title: itinerary.clonedFrom.title,
        }
      : null,
    days: itinerary.days.map((day, index) => toDayView(day, index, startDate)),
    cityGroups: buildCityGroups(
      itinerary.days.map((day) => day.cityId),
      startDate,
    ),
    transportCosts: itinerary.transportCosts.map((cost) => ({
      ...toTransportCostView(cost),
      dayNumber: dayNumberById.get(String(cost.dayId)) ?? null,
    })),
    createdAt: itinerary.createdAt,
    updatedAt: itinerary.updatedAt,
  };
}

export type ItineraryView = ReturnType<typeof toItineraryView>;

function toDayView(day: ItineraryDay, index: number, startDate: string) {
  return {
    _id: String(day._id),
    dayNumber: index + 1,
    date: addDays(startDate, index),
    cityId: day.cityId,
    notes: day.notes,
    activities: day.activities.map((activity) => ({
      _id: String(activity._id),
      name: activity.name,
      description: activity.description,
      time: activity.time ?? null,
      cost: activity.cost ? { amount: activity.cost.amount, currency: activity.cost.currency } : null,
      images: activity.images.map((image) => ({
        _id: String(image._id),
        url: image.url,
        mimeType: image.mimeType,
        sizeBytes: image.sizeBytes,
        originalName: image.originalName,
      })),
    })),
    budgets: day.budgets.map((entry) => ({
      _id: String(entry._id),
      category: entry.category,
      amount: entry.amount,
      currency: entry.currency,
      description: entry.description,
    })),
  };
}

export function toTransportCostView(cost: TransportCost) {
  return {
    _id: String(cost._id),
    mode: cost.mode,
    fromCityId: cost.fromCityId,
    toCityId: cost.toCityId,
    amount: cost.amount,
    currency: cost.currency,
    dayId: String(cost.dayId),
  };
}
