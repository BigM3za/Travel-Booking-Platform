// Owner: Member 5. Loads the moderator's ONE hotel for the /hotel pages (server components only). The hotel id comes
// from the account's assignment (requireModerator), never from the URL; the backend checks the assignment again on
// every call (@AssignedProvider), so another hotel's data can't be read or changed.
import 'server-only';
import { errorMessage, isApiError } from '@/lib/api/errors';
import { serverFetch } from '@/lib/api/server-fetch';
import { requireModerator } from '@/lib/auth/current-user';
import { todayIn } from '@/lib/format/datetime';
import { cityTimezone } from '../place';
import type { HotelDetails } from '../types';

export type MyHotelResult =
  | { hotel: HotelDetails; message?: undefined }
  | { hotel?: undefined; message: string };

/**
 * GET /api/hotels/:id with the moderator's cookies: the profile, photos, policies and every room (inactive ones
 * too, with their availability ranges). An expected API error becomes a message for <ErrorState> (a string, because
 * Next.js hides server error messages in production); anything else goes to error.tsx.
 */
export async function loadMyHotel(): Promise<MyHotelResult & { hotelId: string }> {
  const { providerId } = await requireModerator('HOTEL');
  try {
    return { hotelId: providerId, hotel: await serverFetch<HotelDetails>(`/hotels/${providerId}`) };
  } catch (error) {
    if (!isApiError(error)) throw error;
    return { hotelId: providerId, message: errorMessage(error) };
  }
}

/** Today in the hotel's city (YYYY-MM-DD): the backend checks blocks and the status view in that zone. */
export async function hotelToday(cityId: string): Promise<string> {
  return todayIn(await cityTimezone(cityId));
}
