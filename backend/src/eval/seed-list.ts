// Owner: Member 1. The final evaluation's Seed List (docs/evaluation/SP1_Final_Evaluation_Student_Pack.xlsx) as
// data. Every date is relative to the evaluation date D ("D+5" = 5 days after D, in Cairo local time); every
// amount is in the platform currency, EGP (A-67). The seed, the check script and the kit all read this file.
//
// Accounts U1 to U7 own exactly what their Seed List rows say, nothing more. Rows that need an owner the pack
// doesn't name (HOLD-F5, HB3, the RV1 stays, P4 to P14) use the extra travellers T01 to T12 (A-70).
import { CabinClass } from '../common/enums';

/**
 * The second Egyptian city and airport the Seed List needs (F1, F2, H4, I1, I2, I4). It must come from the
 * official reference datasets with its original ids; it is never invented. If the course names another official
 * city, change it here only.
 */
export const SECOND_CITY = { cityId: 'luxor', airport: 'LXR', label: 'Luxor' } as const;
export const MAIN_CITY = { cityId: 'cairo', airport: 'CAI', countryCode: 'EG', zone: 'Africa/Cairo' } as const;

/** The evaluation database must end with this (and match --confirm). */
export const EVAL_DB_SUFFIX = '_eval';
/** Reference collections that reset keeps (official data with original ids, and the FX cache). */
export const KEPT_COLLECTIONS = ['countries', 'cities', 'airports', 'attractions', 'currencies', 'exchange_rates'] as const;
/** Where the seed records D and the id of every Seed ID (read by check and re-apply). */
export const META_COLLECTION = 'eval_meta';

/** History rows lie at least this many days before the earlier of today and D. */
export const HISTORY_MARGIN_DAYS = 7;

export interface AccountSpec {
  key: string;
  email: string;
  name: string;
  role: 'ADMIN' | 'USER' | 'AIRLINE_MODERATOR' | 'HOTEL_MODERATOR';
  /** Airline or hotel key for moderators. */
  manages?: string;
  note: string;
}

export const ACCOUNTS: AccountSpec[] = [
  { key: 'A1', email: 'admin@eval.test', name: 'Amira Admin', role: 'ADMIN', note: 'Seeded admin (no admin registration path).' },
  { key: 'U1', email: 'u1.laila@eval.test', name: 'Laila Hassan', role: 'USER', note: 'Main traveller. Never cancel FB1 or HB2.' },
  { key: 'U2', email: 'u2.omar@eval.test', name: 'Omar Farouk', role: 'USER', note: 'Second traveller.' },
  { key: 'U3', email: 'u3.suspended@eval.test', name: 'Sami Nour', role: 'USER', note: 'Suspended.' },
  { key: 'U4', email: 'u4.locked@eval.test', name: 'Hana Adel', role: 'USER', note: 'Locked by 5 failed logins (re-apply U4).' },
  { key: 'U5', email: 'u5.disposable@eval.test', name: 'Karim Said', role: 'USER', note: 'Disposable: deactivated live (ACC-S07).' },
  { key: 'U6', email: 'u6.suspend@eval.test', name: 'Mona Fathy', role: 'USER', note: 'Suspended live (ADM-S03).' },
  { key: 'U7', email: 'u7.reset@eval.test', name: 'Youssef Tarek', role: 'USER', note: 'Password reset live by the admin (ADM-S02).' },
  { key: 'M1', email: 'm1.nilewings@eval.test', name: 'Mariam Gamal', role: 'AIRLINE_MODERATOR', manages: 'AL1', note: 'Moderator of AL1 only.' },
  { key: 'M2', email: 'm2.deltasands@eval.test', name: 'Tamer Wahba', role: 'AIRLINE_MODERATOR', manages: 'AL2', note: 'Moderator of AL2 only.' },
  { key: 'M3', email: 'm3.corniche@eval.test', name: 'Nadia Samir', role: 'HOTEL_MODERATOR', manages: 'H1', note: 'Moderator of H1 only.' },
  { key: 'M4', email: 'm4.gardencity@eval.test', name: 'Adel Mansour', role: 'HOTEL_MODERATOR', manages: 'H2', note: 'Moderator of H2 only.' },
  { key: 'M5', email: 'm5.oasislink@eval.test', name: 'Rania Fouad', role: 'AIRLINE_MODERATOR', manages: 'AL4', note: 'Moderator of AL4 only (suspended live).' },
  ...Array.from({ length: 12 }, (_, i): AccountSpec => {
    const n = String(i + 1).padStart(2, '0');
    return {
      key: `T${n}`,
      email: `t${n}.traveller@eval.test`,
      name: `${['Ali', 'Dina', 'Fady', 'Ghada', 'Hossam', 'Iman', 'Jana', 'Khaled', 'Lina', 'Marwan', 'Noha', 'Rami'][i]} Extra`,
      role: 'USER',
      note: i === 11 ? 'Owns HOLD-F5 and HB3.' : 'Extra traveller: an RV1 stay and review, and one of P4 to P14.',
    };
  }),
];

/** Not seeded: prepared for live creation (Seed List NEW-MOD, ACC-S01). */
export const LIVE_ACCOUNTS = {
  newModeratorEmail: 'new.moderator@eval.test',
  newModeratorName: 'Salma Live',
  registrationEmail: 'live.register@eval.test',
  registrationName: 'Live Traveller',
};

export const AIRLINES = {
  AL1: { name: 'Nile Wings', code: 'NW', logo: [20, 90, 160] as [number, number, number] },
  AL2: { name: 'Delta Sands Air', code: 'DS', logo: [190, 120, 30] as [number, number, number] },
  AL4: { name: 'Oasis Link', code: 'OL', logo: [40, 140, 90] as [number, number, number] },
} as const;

/** Seed List AL3 / H3: NOT seeded, created live by the admin (ADM-S01). */
export const LIVE_PROVIDERS = {
  airline: { name: 'Red Sea Air', code: 'RS', logoFile: 'files/al3-logo.png' },
  hotel: {
    name: 'Zamalek Riverside Hotel',
    address: '12 Abu El Feda Street, Zamalek',
    cityId: 'cairo',
    countryCode: 'EG',
    starClass: 4,
    photoFile: 'files/h3-photo.jpg',
  },
};

/** AL1 and the hotels: 7 days = 100%, 3 days = 50%, 1 day = 20% (A-22: the highest threshold that applies). */
export const REFUND_TIERS = [
  { daysBefore: 7, refundPercent: 100 },
  { daysBefore: 3, refundPercent: 50 },
  { daysBefore: 1, refundPercent: 20 },
];

export interface CabinSpec {
  cabinClass: CabinClass;
  seatsTotal: number;
  price: number;
  freeBags: number;
  maxBagKg: number;
}
const economy = (seatsTotal: number, price = 1000): CabinSpec => ({ cabinClass: CabinClass.ECONOMY, seatsTotal, price, freeBags: 1, maxBagKg: 23 });
const business = (seatsTotal: number, price = 2000): CabinSpec => ({ cabinClass: CabinClass.BUSINESS, seatsTotal, price, freeBags: 2, maxBagKg: 32 });

export interface FlightSpec {
  key: string;
  airline: keyof typeof AIRLINES;
  flightNumber: string;
  from: string;
  to: string;
  /** Days after D (local date at the departure airport). */
  day: number;
  /** Local departure time at the departure airport. */
  departs: string;
  durationMinutes: number;
  cabins: CabinSpec[];
}

export const FLIGHTS: FlightSpec[] = [
  { key: 'F1', airline: 'AL1', flightNumber: 'NW101', from: MAIN_CITY.airport, to: SECOND_CITY.airport, day: 5, departs: '08:00', durationMinutes: 65, cabins: [economy(30), business(8)] },
  { key: 'F2', airline: 'AL1', flightNumber: 'NW102', from: SECOND_CITY.airport, to: MAIN_CITY.airport, day: 9, departs: '18:00', durationMinutes: 65, cabins: [economy(30), business(8)] },
  { key: 'F3', airline: 'AL1', flightNumber: 'NW301', from: 'CAI', to: 'RUH', day: 12, departs: '10:00', durationMinutes: 150, cabins: [economy(1)] },
  { key: 'F4', airline: 'AL1', flightNumber: 'NW401', from: 'CAI', to: 'LHR', day: 5, departs: '09:00', durationMinutes: 300, cabins: [economy(20), business(6)] },
  { key: 'F5', airline: 'AL1', flightNumber: 'NW501', from: 'CAI', to: 'CDG', day: 12, departs: '07:00', durationMinutes: 290, cabins: [economy(20)] },
  // F6 is booked on a future date, then moved into the past and marked Departed (history row, A-70).
  { key: 'F6', airline: 'AL1', flightNumber: 'NW601', from: 'CAI', to: 'FRA', day: 3, departs: '09:00', durationMinutes: 270, cabins: [economy(20)] },
  { key: 'F7', airline: 'AL1', flightNumber: 'NW701', from: 'CAI', to: 'JFK', day: 10, departs: '10:00', durationMinutes: 660, cabins: [economy(30), business(8)] },
  { key: 'F8', airline: 'AL2', flightNumber: 'DS801', from: 'DXB', to: 'LHR', day: 6, departs: '08:30', durationMinutes: 450, cabins: [economy(30)] },
  { key: 'F9', airline: 'AL4', flightNumber: 'OL901', from: 'RUH', to: 'DXB', day: 7, departs: '12:00', durationMinutes: 120, cabins: [economy(30)] },
  { key: 'F10', airline: 'AL2', flightNumber: 'DS110', from: 'DXB', to: MAIN_CITY.airport, day: 5, departs: '07:30', durationMinutes: 225, cabins: [economy(30)] },
  { key: 'F11', airline: 'AL2', flightNumber: 'DS111', from: MAIN_CITY.airport, to: 'DXB', day: 8, departs: '16:00', durationMinutes: 210, cabins: [economy(30)] },
];

/** F4's departure is changed by its moderator after FB1 and FB3 exist, so U1 gets a schedule-change notification (NOT1). */
export const F4_NEW_DEPARTS = '10:30';

/** Seed List EMPTY: no flight on this route and date (the eval database has only the flights above). */
export const EMPTY_SEARCH = { from: 'CAI', to: 'HND', day: 5 };

export interface RoomSpec {
  key: string;
  name: string;
  type: string;
  beds: number;
  maxOccupancy: number;
  pricePerNight: number;
}

export const HOTELS = {
  H1: {
    name: 'Nile Corniche Hotel',
    address: '1113 Corniche El Nil, Garden City',
    cityId: MAIN_CITY.cityId,
    countryCode: 'EG',
    starClass: 5,
    description: 'A riverside hotel with Nile views, a rooftop pool and a short walk to downtown Cairo.',
    amenities: ['Free Wi-Fi', 'Pool', 'Spa', 'Restaurant', 'Airport shuttle', 'Gym'],
    photos: 3,
    moderator: 'M3',
    rooms: [
      { key: 'R1', name: '101', type: 'Double', beds: 1, maxOccupancy: 2, pricePerNight: 1000 },
      { key: 'R2', name: '102', type: 'Double', beds: 1, maxOccupancy: 2, pricePerNight: 1500 },
      { key: 'R3', name: '103', type: 'Double', beds: 1, maxOccupancy: 2, pricePerNight: 1200 },
      { key: 'R4', name: '104', type: 'Double', beds: 1, maxOccupancy: 2, pricePerNight: 1100 },
      { key: 'R5', name: '105', type: 'Double', beds: 1, maxOccupancy: 2, pricePerNight: 1300 },
      { key: 'R6', name: '106', type: 'Suite', beds: 2, maxOccupancy: 2, pricePerNight: 2000 },
      { key: 'R7', name: '107', type: 'Suite', beds: 2, maxOccupancy: 2, pricePerNight: 2000 },
      { key: 'R8', name: '108', type: 'Twin', beds: 2, maxOccupancy: 2, pricePerNight: 900 },
    ] as RoomSpec[],
  },
  H2: {
    name: 'Garden City Inn',
    address: '8 Kasr El Ainy Street, Garden City',
    cityId: MAIN_CITY.cityId,
    countryCode: 'EG',
    starClass: 3,
    description: 'A quiet guesthouse near the Nile, unrated so far.',
    amenities: ['Free Wi-Fi', 'Breakfast'],
    photos: 1,
    moderator: 'M4',
    rooms: [
      { key: 'H2-201', name: '201', type: 'Double', beds: 1, maxOccupancy: 2, pricePerNight: 800 },
      { key: 'H2-202', name: '202', type: 'Double', beds: 1, maxOccupancy: 2, pricePerNight: 800 },
    ] as RoomSpec[],
  },
  H4: {
    name: 'Temple View Hotel',
    address: 'Corniche El Nil, East Bank',
    cityId: SECOND_CITY.cityId,
    countryCode: 'EG',
    starClass: 4,
    description: 'Rooms facing the river and the West Bank hills.',
    amenities: ['Free Wi-Fi', 'Pool', 'Breakfast'],
    photos: 1,
    moderator: undefined,
    rooms: [
      { key: 'H4-301', name: '301', type: 'Double', beds: 1, maxOccupancy: 2, pricePerNight: 950 },
      { key: 'H4-302', name: '302', type: 'Double', beds: 1, maxOccupancy: 2, pricePerNight: 950 },
    ] as RoomSpec[],
  },
} as const;

export type HotelKey = keyof typeof HOTELS;
export const HOTEL_CHECK_IN = '14:00';
export const HOTEL_CHECK_OUT = '12:00';
/** Every seeded room is bookable for the nights D+1 .. D+30 (the range end is the day after the last night). */
export const ROOM_AVAILABILITY = { from: 1, toExclusive: 31 };
/** R5's block covers the nights D+5 .. D+8. */
export const R5_BLOCK = { from: 5, toExclusive: 9 };

/** RV1: 11 reviews on H1 by different users, from Completed stays. U5 is one of them (Seed List U5). */
export const RV1_REVIEWERS = ['U5', 'T01', 'T02', 'T03', 'T04', 'T05', 'T06', 'T07', 'T08', 'T09', 'T10'];
export const RV1_RATINGS = [4, 5, 3, 5, 4, 2, 5, 4, 3, 5, 4];
/** Rooms the RV1 stays use: never R6 (it must stay deletable) and never R7 (HB1's room). */
export const RV1_ROOMS = ['R1', 'R2', 'R3', 'R4', 'R8'];

/** P4 to P14: authors T01 to T11; scores (likes + comments) distinct, except P13 and P14 (same score, different dates). */
export const SEARCH_POSTS = Array.from({ length: 11 }, (_, i) => ({
  key: `P${i + 4}`,
  author: `T${String(i + 1).padStart(2, '0')}`,
  score: i < 9 ? 10 - i : 1,
}));
