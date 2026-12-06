// Owner: Member 3. Flight types for the frontend, mirroring the backend DTOs (Swagger: /api/docs, tag Flights).
// Every `_id` arrives as `id` (Member 1's API helpers normalise it).
import type { Paginated } from '@/lib/api/types';

export interface FlightAirport {
  code: string;
  name: string;
  cityId: string;
  countryCode: string;
  timezone: string;
}

/** One end of a flight: the UTC instant, and the airport whose zone it is shown in (GEN-06). */
export interface FlightEndpoint {
  airport: FlightAirport;
  at: string;
  local: string;
}

export interface FlightAirline {
  id: string;
  name: string;
  code: string;
  logoUrl: string | null;
  isActive: boolean;
}

/** One qualifying cabin of a search result (FLT-12, FLT-15). Totals are for the whole party. */
export interface SearchCabin {
  id: string;
  cabinClass: string;
  pricePerSeat: number;
  totalPrice: number;
  seatsRemaining: number;
  baggage: { freeBags: number; maxBagKg: number };
}

/** One result of GET /api/flights/search. */
export interface FlightSearchResult {
  id: string;
  flightNumber: string;
  airline: FlightAirline;
  departure: FlightEndpoint;
  arrival: FlightEndpoint;
  durationMinutes: number;
  fromPrice: number;
  currency: string;
  cabins: SearchCabin[];
}

export type FlightSearchPage = Paginated<FlightSearchResult>;

/** GET /api/flights/search: "return" is there only for a round trip (FLT-12a). */
export interface FlightSearchResponse {
  tripType: 'ONE_WAY' | 'ROUND_TRIP';
  outbound: FlightSearchPage;
  return?: FlightSearchPage;
}

export interface DetailsCabin {
  id: string;
  cabinClass: string;
  price: number;
  seatsRemaining: number;
  seatsTotal: number;
  baggage: { freeBags: number; maxBagKg: number };
}

/** GET /api/flights/:id (FLT-17). */
export interface FlightDetailsFull {
  id: string;
  flightNumber: string;
  status: 'SCHEDULED' | 'CANCELLED' | 'DEPARTED' | string;
  /** Scheduled, airline active and departure in the future. */
  bookable: boolean;
  airline: FlightAirline;
  departure: FlightEndpoint;
  arrival: FlightEndpoint;
  durationMinutes: number;
  cabins: DetailsCabin[];
  extraBagPolicy: { extraBagPrice: number; maxExtraBags: number } | null;
  cancellationPolicy: { tiers: { daysBefore: number; refundPercent: number }[] };
}

/** The outbound flight a traveller already picked in a round trip (shown above the return list). */
export interface SelectedOutbound {
  id: string;
  flightNumber: string;
  airlineName: string;
  departure: FlightEndpoint;
  arrival: FlightEndpoint;
  cabinClass: string;
  pricePerSeat: number;
}
