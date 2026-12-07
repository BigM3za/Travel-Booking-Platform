// Owner: Member 5. The hotel moderator dashboard's pure logic (HTL-01, HTL-03 to HTL-06, HTL-08 to HTL-10): the
// form checks, which mirror the backend DTOs (hotel.dto.ts, room.dto.ts, availability.dto.ts), and the helpers for
// the room status view. Numbers are typed as text and converted here, so an empty box is an error, not a silent 0.
// Unit-tested in tests/unit/hotels-manage.test.ts. The backend checks everything again.
import { z } from 'zod';
import { firstParam, type SearchParams } from '@/lib/api/pagination';
import { addDays, isYmd } from '@/lib/format/datetime';
import type { NightStatus } from '../types';

/** backend MAX_IMAGES_PER_ENTITY (GEN-08). */
export const MAX_HOTEL_PHOTOS = 5;
/** backend SetHotelPoliciesDto: at most 20 tiers. */
export const MAX_TIERS = 20;
/** backend MAX_STATUS_NIGHTS: the status view shows at most 62 nights at a time. */
export const MAX_STATUS_NIGHTS = 62;
/** The status view's default window. */
export const DEFAULT_STATUS_NIGHTS = 14;
/** backend MAX_BLOCK_NIGHTS. */
export const MAX_BLOCK_NIGHTS = 366;

const whole = (message: string) => z.string().trim().regex(/^\d+$/, message).transform(Number);
const atLeastOne = (what: string) =>
  whole(`Enter a whole number of ${what}, 1 or more`).pipe(z.number().min(1, `At least 1`));
const price = z
  .string()
  .trim()
  .regex(/^\d+(\.\d{1,2})?$/, 'Enter a price with at most 2 decimals, e.g. 90 or 89.50')
  .transform(Number)
  .pipe(z.number().min(0.01, 'The price must be more than 0'));

/** "Pool, Free Wi-Fi\nSpa" → ["Pool", "Free Wi-Fi", "Spa"]: one per line or comma-separated, blanks and repeats dropped. */
export function parseAmenities(text: string): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const part of text.split(/[\n,]/)) {
    const value = part.trim();
    if (value && !seen.has(value.toLowerCase())) {
      seen.add(value.toLowerCase());
      result.push(value);
    }
  }
  return result;
}

/** HTL-01: the hotel profile (CreateHotelDto limits). Location is a city of the chosen country (the backend checks). */
export const hotelProfileSchema = z.object({
  name: z.string().trim().min(1, 'Enter the hotel name').max(150, 'At most 150 characters'),
  address: z.string().trim().min(1, 'Enter the address').max(300, 'At most 300 characters'),
  countryCode: z.string().min(1, 'Choose a country'),
  cityId: z.string().min(1, 'Choose a city'),
  description: z.string().trim().max(5000, 'At most 5000 characters'),
  starClass: z.string().regex(/^[1-5]$/, 'Choose 1 to 5 stars').transform(Number),
  amenities: z
    .string()
    .transform(parseAmenities)
    .pipe(
      z
        .array(z.string().max(60, 'Each amenity can be at most 60 characters'))
        .max(50, 'At most 50 amenities'),
    ),
});
export type HotelProfileInput = z.input<typeof hotelProfileSchema>;

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** HTL-10: one tier. "7 days or more before check-in: 50% refund". */
const tierSchema = z.object({
  daysBefore: whole('Enter a whole number of days, 0 or more'),
  refundPercent: z
    .string()
    .trim()
    .regex(/^\d+(\.\d+)?$/, 'Enter a percentage from 0 to 100')
    .transform(Number)
    .pipe(z.number().max(100, 'At most 100')),
});

/** HTL-09, HTL-10: times as HH:mm; each days-before threshold used once (the backend's DUPLICATE_TIER_THRESHOLD). */
export const hotelPoliciesSchema = z
  .object({
    checkInTime: z.string().regex(TIME, 'Enter a time such as 14:00'),
    checkOutTime: z.string().regex(TIME, 'Enter a time such as 12:00'),
    cancellationTiers: z.array(tierSchema).max(MAX_TIERS, `At most ${MAX_TIERS} tiers`),
  })
  .superRefine((value, ctx) => {
    const seen = new Map<number, number>();
    value.cancellationTiers.forEach((tier, index) => {
      if (seen.has(tier.daysBefore)) {
        ctx.addIssue({
          code: 'custom',
          path: ['cancellationTiers', index, 'daysBefore'],
          message: 'Each number of days can be used only once',
        });
      } else {
        seen.set(tier.daysBefore, index);
      }
    });
  });
export type HotelPoliciesInput = z.input<typeof hotelPoliciesSchema>;

/** HTL-03: a new room. The name (room number) must be unique in the hotel: the backend answers 409 ROOM_NAME_TAKEN. */
export const roomCreateSchema = z.object({
  name: z.string().trim().min(1, 'Enter the room number or name').max(50, 'At most 50 characters'),
  type: z.string().trim().min(1, 'Enter the room type, e.g. Double').max(50, 'At most 50 characters'),
  beds: atLeastOne('beds'),
  maxOccupancy: atLeastOne('guests'),
  pricePerNight: price,
});
export type RoomCreateInput = z.input<typeof roomCreateSchema>;

/** HTL-05: what a room edit may change (the backend keeps the name and type). Prices of existing bookings never change. */
export const roomEditSchema = z.object({
  beds: atLeastOne('beds'),
  maxOccupancy: atLeastOne('guests'),
  pricePerNight: price,
});
export type RoomEditInput = z.input<typeof roomEditSchema>;

const dateRange = z
  .object({
    startDate: z.string().refine(isYmd, 'Choose the first night'),
    endDate: z.string().refine(isYmd, 'Choose the day after the last night'),
  })
  .refine((v) => !isYmd(v.startDate) || !isYmd(v.endDate) || v.endDate > v.startDate, {
    path: ['endDate'],
    message: 'The end must be after the start',
  });

/** HTL-04, HTL-05: a bookable range (the backend refuses overlaps and removing booked nights). */
export const rangeSchema = dateRange;
export type RangeInput = z.input<typeof rangeSchema>;

/** HTL-06: a block, from today (in the hotel's zone) and at most 366 nights. */
export function blockSchema(today: string) {
  return dateRange.superRefine((v, ctx) => {
    if (isYmd(v.startDate) && v.startDate < today) {
      ctx.addIssue({ code: 'custom', path: ['startDate'], message: "A block can't start in the past" });
    }
    if (isYmd(v.startDate) && isYmd(v.endDate) && nightsBetween(v.startDate, v.endDate) > MAX_BLOCK_NIGHTS) {
      ctx.addIssue({ code: 'custom', path: ['endDate'], message: `A block can cover at most ${MAX_BLOCK_NIGHTS} nights` });
    }
  });
}

/** Nights from start (first night) to end (the day after the last), e.g. 10th to 13th = 3. */
export function nightsBetween(start: string, end: string): number {
  return Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86_400_000);
}

export interface StatusWindow {
  from: string;
  to: string;
  roomId?: string;
}

/**
 * HTL-08: the status view's dates from the URL (?from=&to=&roomId=). Defaults: from today, 14 nights. A bad or
 * reversed "to" falls back to the default; more than 62 nights is cut to 62 (the backend's limit).
 */
export function readStatusWindow(params: SearchParams, today: string): StatusWindow {
  const fromParam = firstParam(params.from);
  const toParam = firstParam(params.to);
  const roomId = firstParam(params.roomId);
  const from = fromParam && isYmd(fromParam) ? fromParam : today;
  let to = toParam && isYmd(toParam) && toParam > from ? toParam : addDays(from, DEFAULT_STATUS_NIGHTS);
  if (nightsBetween(from, to) > MAX_STATUS_NIGHTS) to = addDays(from, MAX_STATUS_NIGHTS);
  return { from, to, roomId: roomId && /^[a-f0-9]{24}$/i.test(roomId) ? roomId : undefined };
}

/** The same window moved by its own length (earlier: -1, later: +1). */
export function shiftWindow(window: StatusWindow, direction: -1 | 1): StatusWindow {
  const nights = nightsBetween(window.from, window.to);
  return { ...window, from: addDays(window.from, direction * nights), to: addDays(window.to, direction * nights) };
}

/** /hotel/availability (or a room page) with the window in the URL. */
export function statusWindowHref(pathname: string, window: StatusWindow): string {
  const params = new URLSearchParams({ from: window.from, to: window.to });
  if (window.roomId) params.set('roomId', window.roomId);
  return `${pathname}?${params.toString()}`;
}

export interface BlockSpan {
  blockId: string;
  startDate: string;
  /** The day after the last blocked night shown. */
  endDate: string;
  nights: number;
}

/**
 * HTL-06: the moderator's blocks in a status-view window, from its BLOCKED_RANGE nights. Consecutive nights of the
 * same block become one span (a block that runs past the window is cut at its edge).
 */
export function groupBlocks(nights: NightStatus[]): BlockSpan[] {
  const spans: BlockSpan[] = [];
  for (const night of nights) {
    if (night.status !== 'BLOCKED' || night.reason !== 'BLOCKED_RANGE' || !night.blockId) continue;
    const last = spans.at(-1);
    if (last && last.blockId === night.blockId && last.endDate === night.date) {
      last.endDate = addDays(night.date, 1);
      last.nights += 1;
    } else {
      spans.push({ blockId: night.blockId, startDate: night.date, endDate: addDays(night.date, 1), nights: 1 });
    }
  }
  return spans;
}

/** How many nights of a room are Available, Booked and Blocked (for the row summary and screen readers). */
export function countStatuses(nights: NightStatus[]): Record<NightStatus['status'], number> {
  const counts = { AVAILABLE: 0, BOOKED: 0, BLOCKED: 0 };
  for (const night of nights) counts[night.status] += 1;
  return counts;
}

/** A night's label in the status view: "Available", "Booked: HB-7K2M9Q", "Blocked", "Not open for booking". */
export function nightLabel(night: NightStatus): string {
  if (night.status === 'AVAILABLE') return 'Available';
  if (night.status === 'BOOKED') {
    const held = night.bookingStatus === 'PENDING_PAYMENT' ? ' (awaiting payment)' : '';
    return night.reference ? `Booked: ${night.reference}${held}` : `Booked${held}`;
  }
  return night.reason === 'NOT_OPEN' ? 'Not open for booking' : 'Blocked';
}
