// Owner: Member 3. FLT-01: loads the moderator's ONE airline for the dashboard pages (server components only).
import 'server-only';
import { errorMessage, isApiError } from '@/lib/api/errors';
import { serverFetch } from '@/lib/api/server-fetch';
import type { AirlineFlightsPage, AirlineProfile } from './airline-utils';

export type AirlineResult = { airline: AirlineProfile; message?: undefined } | { airline?: undefined; message: string };

/**
 * GET /api/airlines/:id with the moderator's cookies. An expected API error becomes a message the page shows
 * with <ErrorState> (a string, because Next.js hides server error messages in production); anything else is
 * thrown to error.tsx.
 */
export async function loadAirline(providerId: string): Promise<AirlineResult> {
  try {
    return { airline: await serverFetch<AirlineProfile>(`/airlines/${providerId}`) };
  } catch (error) {
    if (!isApiError(error)) throw error;
    return { message: errorMessage(error) };
  }
}

/** How many Scheduled flights the airline has, or null when the count is not available (the home page still works). */
export async function countScheduledFlights(providerId: string): Promise<number | null> {
  try {
    const data = await serverFetch<AirlineFlightsPage>(`/airlines/${providerId}/flights`, {
      query: { status: 'SCHEDULED', limit: 1 },
    });
    return data.total;
  } catch (error) {
    if (!isApiError(error)) throw error;
    return null;
  }
}
