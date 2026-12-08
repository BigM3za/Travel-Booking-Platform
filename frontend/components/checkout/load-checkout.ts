// Owner: Member 6. Server-side loading shared by /checkout/[type]/[id] and its result page.
// Only travellers book (the backend refuses other roles too). The booking is read with the user's cookies on
// every request: another user's booking is a 404 from the backend, shown as this route's not-found page.
import 'server-only';
import { notFound } from 'next/navigation';
import { serverFetch } from '@/lib/api/server-fetch';
import { requireRole } from '@/lib/auth/current-user';
import { bookingApiPath, isBookingId, parseCheckoutType, type CheckoutBooking, type CheckoutType } from './checkout-utils';

export async function loadCheckoutParams(params: Promise<{ type: string; id: string }>): Promise<{ type: CheckoutType; id: string }> {
  await requireRole('USER');
  const { type: rawType, id } = await params;
  const type = parseCheckoutType(rawType);
  if (!type || !isBookingId(id)) notFound();
  return { type, id };
}

/**
 * Throws the ApiError, so the page can show the backend's message. Pages call notFound() for a 404 in their
 * catch block: notFoundOn404 would throw Next's not-found signal INSIDE their try, where the catch would swallow it.
 */
export function loadBooking(type: CheckoutType, id: string): Promise<CheckoutBooking> {
  return serverFetch<CheckoutBooking>(bookingApiPath(type, id));
}
