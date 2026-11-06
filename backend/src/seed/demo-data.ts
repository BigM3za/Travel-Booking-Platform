// Owner: Member 1. ACC-18, A-52. The demo accounts and catalogue created by `npm run seed`.
// Every airline, hotel, address and person here is FICTIONAL. All demo accounts share the password
// from SEED_PASSWORD (never committed). Emails use the reserved ".test" domain.
import { CabinClass, ProviderType, Role } from '../common/enums';

export interface DemoUser {
  email: string;
  name: string;
  role: Role;
  preferredCurrency?: string;
  /** For moderators: the airline code or hotel key they manage (ACC-13). */
  manages?: { providerType: ProviderType; key: string };
}

export interface DemoAirline {
  code: string;
  name: string;
  baggagePolicy: { extraBagPrice: number; maxExtraBags: number };
  cancellationTiers: { daysBefore: number; refundPercent: number }[];
}

export interface DemoCabin {
  cabinClass: CabinClass;
  seatsTotal: number;
  price: number;
  freeBags: number;
  maxBagKg: number;
}

export interface DemoRoute {
  airline: string;
  flightNumber: string;
  from: string;
  to: string;
  /** Local departure time at the departure airport, "HH:mm". */
  departs: string;
  durationMinutes: number;
  cabins: DemoCabin[];
}

export interface DemoRoom {
  name: string;
  type: string;
  beds: number;
  maxOccupancy: number;
  pricePerNight: number;
}

export interface DemoHotel {
  key: string;
  name: string;
  cityId: string;
  countryCode: string;
  address: string;
  description: string;
  starClass: number;
  amenities: string[];
  checkInTime: string;
  checkOutTime: string;
  cancellationTiers: { daysBefore: number; refundPercent: number }[];
  rooms: DemoRoom[];
}

/** Scheduled flights are seeded for this many days ahead, so there are bookable flights through Milestone 2 (11 Dec). */
export const FLIGHT_DAYS_AHEAD = 60;
/** Seeded rooms stay bookable for this many days ahead (A-24: no range means not bookable). */
export const ROOM_AVAILABILITY_DAYS_AHEAD = 180;

export const DEMO_AIRLINES: DemoAirline[] = [
  {
    code: 'SPX',
    name: 'Sphinx Air',
    baggagePolicy: { extraBagPrice: 40, maxExtraBags: 2 },
    cancellationTiers: [
      { daysBefore: 30, refundPercent: 100 },
      { daysBefore: 7, refundPercent: 50 },
      { daysBefore: 1, refundPercent: 10 },
    ],
  },
  {
    code: 'FGA',
    name: 'Falcon Gulf Airways',
    baggagePolicy: { extraBagPrice: 55, maxExtraBags: 3 },
    cancellationTiers: [
      { daysBefore: 14, refundPercent: 100 },
      { daysBefore: 3, refundPercent: 40 },
    ],
  },
  {
    code: 'ASW',
    name: 'Atlas Skyways',
    baggagePolicy: { extraBagPrice: 60, maxExtraBags: 2 },
    cancellationTiers: [
      { daysBefore: 21, refundPercent: 90 },
      { daysBefore: 7, refundPercent: 50 },
      { daysBefore: 2, refundPercent: 0 },
    ],
  },
];

const economy = (seatsTotal: number, price: number): DemoCabin => ({
  cabinClass: CabinClass.ECONOMY,
  seatsTotal,
  price,
  freeBags: 1,
  maxBagKg: 23,
});
const business = (seatsTotal: number, price: number): DemoCabin => ({
  cabinClass: CabinClass.BUSINESS,
  seatsTotal,
  price,
  freeBags: 2,
  maxBagKg: 32,
});

/** Daily routes between all 8 official airports. */
export const DEMO_ROUTES: DemoRoute[] = [
  { airline: 'SPX', flightNumber: 'SPX101', from: 'CAI', to: 'DXB', departs: '08:00', durationMinutes: 210, cabins: [economy(30, 180), business(8, 520)] },
  { airline: 'SPX', flightNumber: 'SPX102', from: 'DXB', to: 'CAI', departs: '14:00', durationMinutes: 225, cabins: [economy(30, 180), business(8, 520)] },
  // Concurrency demo (FLT-22): only 5 Economy seats, so parallel holds visibly run out.
  { airline: 'SPX', flightNumber: 'SPX105', from: 'CAI', to: 'DXB', departs: '20:00', durationMinutes: 210, cabins: [economy(5, 150)] },
  { airline: 'SPX', flightNumber: 'SPX201', from: 'CAI', to: 'LHR', departs: '10:00', durationMinutes: 300, cabins: [economy(30, 320), business(8, 1100)] },
  { airline: 'SPX', flightNumber: 'SPX202', from: 'LHR', to: 'CAI', departs: '17:00', durationMinutes: 290, cabins: [economy(30, 320), business(8, 1100)] },
  { airline: 'SPX', flightNumber: 'SPX301', from: 'CAI', to: 'RUH', departs: '07:00', durationMinutes: 150, cabins: [economy(30, 150), business(6, 450)] },
  { airline: 'SPX', flightNumber: 'SPX302', from: 'RUH', to: 'CAI', departs: '12:00', durationMinutes: 155, cabins: [economy(30, 150), business(6, 450)] },
  // Frankfurt (FRA, Europe/Berlin) was added to the official data on 2026-11-03. New flight numbers, so a
  // rerun on an already seeded database only adds these routes and never changes existing flights.
  { airline: 'SPX', flightNumber: 'SPX401', from: 'CAI', to: 'FRA', departs: '09:00', durationMinutes: 260, cabins: [economy(30, 280), business(8, 900)] },
  { airline: 'SPX', flightNumber: 'SPX402', from: 'FRA', to: 'CAI', departs: '15:30', durationMinutes: 245, cabins: [economy(30, 280), business(8, 900)] },
  { airline: 'FGA', flightNumber: 'FGA11', from: 'DXB', to: 'LHR', departs: '09:00', durationMinutes: 450, cabins: [economy(40, 420), business(10, 1600)] },
  { airline: 'FGA', flightNumber: 'FGA12', from: 'LHR', to: 'DXB', departs: '21:00', durationMinutes: 420, cabins: [economy(40, 420), business(10, 1600)] },
  { airline: 'FGA', flightNumber: 'FGA21', from: 'DXB', to: 'HND', departs: '02:30', durationMinutes: 570, cabins: [economy(40, 650), business(10, 2400)] },
  { airline: 'FGA', flightNumber: 'FGA22', from: 'HND', to: 'DXB', departs: '22:00', durationMinutes: 660, cabins: [economy(40, 650), business(10, 2400)] },
  { airline: 'FGA', flightNumber: 'FGA31', from: 'RUH', to: 'DXB', departs: '06:30', durationMinutes: 120, cabins: [economy(30, 120), business(6, 380)] },
  { airline: 'FGA', flightNumber: 'FGA32', from: 'DXB', to: 'RUH', departs: '18:30', durationMinutes: 115, cabins: [economy(30, 120), business(6, 380)] },
  { airline: 'ASW', flightNumber: 'ASW1', from: 'LHR', to: 'JFK', departs: '11:00', durationMinutes: 480, cabins: [economy(40, 480), business(10, 2200)] },
  { airline: 'ASW', flightNumber: 'ASW2', from: 'JFK', to: 'LHR', departs: '19:00', durationMinutes: 420, cabins: [economy(40, 480), business(10, 2200)] },
  { airline: 'ASW', flightNumber: 'ASW5', from: 'CDG', to: 'JFK', departs: '13:00', durationMinutes: 510, cabins: [economy(40, 460), business(10, 2100)] },
  { airline: 'ASW', flightNumber: 'ASW6', from: 'JFK', to: 'CDG', departs: '18:30', durationMinutes: 450, cabins: [economy(40, 460), business(10, 2100)] },
  { airline: 'ASW', flightNumber: 'ASW9', from: 'CDG', to: 'CAI', departs: '09:30', durationMinutes: 270, cabins: [economy(30, 300), business(8, 950)] },
  { airline: 'ASW', flightNumber: 'ASW10', from: 'CAI', to: 'CDG', departs: '15:00', durationMinutes: 300, cabins: [economy(30, 300), business(8, 950)] },
];

const standardTiers = [
  { daysBefore: 7, refundPercent: 100 },
  { daysBefore: 2, refundPercent: 50 },
];

export const DEMO_HOTELS: DemoHotel[] = [
  {
    key: 'nile-garden',
    name: 'Nile Garden Hotel',
    cityId: 'cairo',
    countryCode: 'EG',
    address: '12 River Walk, Garden District, Cairo (fictional)',
    description: 'A quiet riverside hotel with a rooftop terrace. Demo data.',
    starClass: 4,
    amenities: ['Free Wi-Fi', 'Pool', 'Breakfast', 'Airport shuttle'],
    checkInTime: '14:00',
    checkOutTime: '12:00',
    cancellationTiers: standardTiers,
    rooms: [
      { name: '101', type: 'Single', beds: 1, maxOccupancy: 1, pricePerNight: 60 },
      { name: '102', type: 'Double', beds: 1, maxOccupancy: 2, pricePerNight: 90 },
      { name: '201', type: 'Twin', beds: 2, maxOccupancy: 2, pricePerNight: 95 },
      { name: '301', type: 'Family Suite', beds: 3, maxOccupancy: 4, pricePerNight: 160 },
    ],
  },
  {
    key: 'palm-creek',
    name: 'Palm Creek Suites',
    cityId: 'dubai',
    countryCode: 'AE',
    address: '8 Creekside Avenue, Dubai (fictional)',
    description: 'Modern suites by the creek. Demo data.',
    starClass: 5,
    amenities: ['Free Wi-Fi', 'Pool', 'Spa', 'Gym', 'Breakfast'],
    checkInTime: '15:00',
    checkOutTime: '12:00',
    cancellationTiers: [
      { daysBefore: 14, refundPercent: 100 },
      { daysBefore: 3, refundPercent: 30 },
    ],
    rooms: [
      { name: 'S1', type: 'Studio', beds: 1, maxOccupancy: 2, pricePerNight: 150 },
      { name: 'S2', type: 'Studio', beds: 1, maxOccupancy: 2, pricePerNight: 150 },
      { name: 'D1', type: 'Deluxe Suite', beds: 2, maxOccupancy: 3, pricePerNight: 240 },
      { name: 'P1', type: 'Penthouse', beds: 3, maxOccupancy: 5, pricePerNight: 420 },
    ],
  },
  {
    key: 'rue-lumiere',
    name: 'Rue Lumière Hotel',
    cityId: 'paris',
    countryCode: 'FR',
    address: '27 Rue des Lanternes, Paris (fictional)',
    description: 'A small boutique hotel near the river. Demo data.',
    starClass: 4,
    amenities: ['Free Wi-Fi', 'Breakfast', 'Bar'],
    checkInTime: '15:00',
    checkOutTime: '11:00',
    cancellationTiers: standardTiers,
    rooms: [
      { name: '11', type: 'Single', beds: 1, maxOccupancy: 1, pricePerNight: 110 },
      { name: '12', type: 'Double', beds: 1, maxOccupancy: 2, pricePerNight: 150 },
      { name: '21', type: 'Twin', beds: 2, maxOccupancy: 2, pricePerNight: 155 },
      { name: '31', type: 'Junior Suite', beds: 2, maxOccupancy: 3, pricePerNight: 240 },
    ],
  },
  {
    key: 'thames-corner',
    name: 'Thames Corner Inn',
    cityId: 'london',
    countryCode: 'GB',
    address: '3 Wharf Lane, London (fictional)',
    description: 'A friendly inn close to the river. Demo data.',
    starClass: 3,
    amenities: ['Free Wi-Fi', 'Breakfast'],
    checkInTime: '14:00',
    checkOutTime: '11:00',
    cancellationTiers: [{ daysBefore: 3, refundPercent: 100 }],
    rooms: [
      { name: 'A', type: 'Single', beds: 1, maxOccupancy: 1, pricePerNight: 80 },
      { name: 'B', type: 'Double', beds: 1, maxOccupancy: 2, pricePerNight: 120 },
      { name: 'C', type: 'Family', beds: 3, maxOccupancy: 4, pricePerNight: 190 },
    ],
  },
];

export const DEMO_USERS: DemoUser[] = [
  // ACC-18: admins exist only through the seed.
  { email: 'admin1@travel.test', name: 'Admin One', role: Role.ADMIN },
  { email: 'admin2@travel.test', name: 'Admin Two', role: Role.ADMIN },
  // ACC-13: one moderator per demo airline and hotel.
  { email: 'mod.spx@travel.test', name: 'Sphinx Air Moderator', role: Role.AIRLINE_MODERATOR, manages: { providerType: ProviderType.AIRLINE, key: 'SPX' } },
  { email: 'mod.fga@travel.test', name: 'Falcon Gulf Moderator', role: Role.AIRLINE_MODERATOR, manages: { providerType: ProviderType.AIRLINE, key: 'FGA' } },
  { email: 'mod.asw@travel.test', name: 'Atlas Skyways Moderator', role: Role.AIRLINE_MODERATOR, manages: { providerType: ProviderType.AIRLINE, key: 'ASW' } },
  { email: 'mod.nile-garden@travel.test', name: 'Nile Garden Moderator', role: Role.HOTEL_MODERATOR, manages: { providerType: ProviderType.HOTEL, key: 'nile-garden' } },
  { email: 'mod.palm-creek@travel.test', name: 'Palm Creek Moderator', role: Role.HOTEL_MODERATOR, manages: { providerType: ProviderType.HOTEL, key: 'palm-creek' } },
  { email: 'mod.rue-lumiere@travel.test', name: 'Rue Lumiere Moderator', role: Role.HOTEL_MODERATOR, manages: { providerType: ProviderType.HOTEL, key: 'rue-lumiere' } },
  { email: 'mod.thames-corner@travel.test', name: 'Thames Corner Moderator', role: Role.HOTEL_MODERATOR, manages: { providerType: ProviderType.HOTEL, key: 'thames-corner' } },
  // Registered travellers.
  { email: 'user1@travel.test', name: 'Sara Demo', role: Role.USER, preferredCurrency: 'EGP' },
  { email: 'user2@travel.test', name: 'Omar Demo', role: Role.USER, preferredCurrency: 'USD' },
  { email: 'user3@travel.test', name: 'Lina Demo', role: Role.USER, preferredCurrency: 'EUR' },
];
