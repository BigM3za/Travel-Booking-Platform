// Owner: Member 1. The home page's search forms (GEN-15): their browser checks and the results URL they
// open. Pure (no React), unit-tested.
//
// The URLs use the backend's own query names (A-66), so Member 3's /flights and Member 5's /hotels pages
// can pass their searchParams straight to GET /api/flights/search and GET /api/hotels/search:
//   /flights?from=CAI&to=DXB&departureDate=2030-06-10&returnDate=2030-06-17&adults=2&children=1&cabinClass=ECONOMY
//   /hotels?cityId=cairo&checkIn=2030-06-10&checkOut=2030-06-13&guests=2&rooms=1
//
// The checks only mirror rules the backend already enforces (FLT-11, FLT-12, HTL-11); the backend checks
// them again, and the dates against the airport's or hotel's own time zone.
import { z } from 'zod';
import { isYmd } from './format/datetime';

export const CABIN_CLASSES = ['ECONOMY', 'PREMIUM_ECONOMY', 'BUSINESS', 'FIRST'] as const;
export type CabinClass = (typeof CABIN_CLASSES)[number];

export const CABIN_LABEL: Record<CabinClass, string> = {
  ECONOMY: 'Economy',
  PREMIUM_ECONOMY: 'Premium economy',
  BUSINESS: 'Business',
  FIRST: 'First',
};

const count = (min: number, message: string) =>
  z.number({ error: 'Enter a number' }).int({ error: 'Enter a whole number' }).min(min, { error: message });

/** @param today YYYY-MM-DD in the browser's zone: dates before it are refused. */
export function flightSearchSchema(today: string) {
  return z
    .object({
      tripType: z.enum(['ONE_WAY', 'ROUND_TRIP']),
      from: z.string().min(1, { error: 'Choose where you fly from' }),
      to: z.string().min(1, { error: 'Choose where you fly to' }),
      departureDate: z.string().refine(isYmd, { error: 'Choose a departure date' }),
      returnDate: z.string(),
      adults: count(1, 'At least 1 adult'),
      children: count(0, "Can't be negative"),
      infants: count(0, "Can't be negative"),
      cabinClass: z.union([z.enum(CABIN_CLASSES), z.literal('')]),
    })
    .superRefine((v, ctx) => {
      if (v.from && v.to && v.from === v.to) {
        ctx.addIssue({ code: 'custom', path: ['to'], message: 'Choose a different airport from the departure one' });
      }
      if (isYmd(v.departureDate) && v.departureDate < today) {
        ctx.addIssue({ code: 'custom', path: ['departureDate'], message: "The departure date can't be in the past" });
      }
      if (v.tripType === 'ROUND_TRIP') {
        if (!isYmd(v.returnDate)) ctx.addIssue({ code: 'custom', path: ['returnDate'], message: 'Choose a return date' });
        else if (isYmd(v.departureDate) && v.returnDate < v.departureDate) {
          ctx.addIssue({ code: 'custom', path: ['returnDate'], message: "The return date can't be before the departure date" });
        }
      }
      if (v.infants > v.adults) {
        ctx.addIssue({ code: 'custom', path: ['infants'], message: 'Each infant travels on an adult’s lap: no more infants than adults' });
      }
    });
}

export type FlightSearchValues = z.output<ReturnType<typeof flightSearchSchema>>;

/** /flights?... for Member 3's results page. Zero children/infants and "any cabin" are left out. */
export function flightSearchHref(v: FlightSearchValues): string {
  const params = new URLSearchParams({ from: v.from, to: v.to, departureDate: v.departureDate });
  if (v.tripType === 'ROUND_TRIP' && v.returnDate) params.set('returnDate', v.returnDate);
  params.set('adults', String(v.adults));
  if (v.children > 0) params.set('children', String(v.children));
  if (v.infants > 0) params.set('infants', String(v.infants));
  if (v.cabinClass) params.set('cabinClass', v.cabinClass);
  return `/flights?${params.toString()}`;
}

/** @param today YYYY-MM-DD in the browser's zone: check-in before it is refused. */
export function hotelSearchSchema(today: string) {
  return z
    .object({
      /** Optional: no destination searches everywhere. */
      countryCode: z.string(),
      /** Optional: narrows the search to one city of the country. */
      cityId: z.string(),
      checkIn: z.string().refine(isYmd, { error: 'Choose a check-in date' }),
      checkOut: z.string().refine(isYmd, { error: 'Choose a check-out date' }),
      guests: count(1, 'At least 1 guest'),
      rooms: count(1, 'At least 1 room'),
    })
    .superRefine((v, ctx) => {
      if (isYmd(v.checkIn) && v.checkIn < today) {
        ctx.addIssue({ code: 'custom', path: ['checkIn'], message: "The check-in date can't be in the past" });
      }
      if (isYmd(v.checkIn) && isYmd(v.checkOut) && v.checkOut <= v.checkIn) {
        ctx.addIssue({ code: 'custom', path: ['checkOut'], message: 'Check-out must be after check-in' });
      }
      if (v.rooms > v.guests) {
        ctx.addIssue({ code: 'custom', path: ['rooms'], message: 'Every room needs at least one guest' });
      }
    });
}

export type HotelSearchValues = z.output<ReturnType<typeof hotelSearchSchema>>;

/** /hotels?... for Member 5's results page: cityId when a city is chosen, else countryCode (never both). */
export function hotelSearchHref(v: HotelSearchValues): string {
  const params = new URLSearchParams();
  if (v.cityId) params.set('cityId', v.cityId);
  else if (v.countryCode) params.set('countryCode', v.countryCode);
  params.set('checkIn', v.checkIn);
  params.set('checkOut', v.checkOut);
  params.set('guests', String(v.guests));
  params.set('rooms', String(v.rooms));
  return `/hotels?${params.toString()}`;
}
