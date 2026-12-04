// Owner: Member 5. HTL-23: the review section of a hotel reservation, for Member 6's /bookings/hotels/[id]:
//
//   import { BookingReview } from '@/components/hotels/booking-review';
//   <BookingReview bookingId={booking.id} status={booking.status} />
//
// Server component. A Completed stay gets the review form (or the review, with Edit and Delete); a Confirmed stay
// a short note that reviews open after check-out; any other status nothing. It reads the traveller's review with
// their cookies on every request (GET /api/hotel-bookings/:id/review), so it is never stale.
import { Card, CardTitle } from '@/components/ui/card';
import { serverFetch } from '@/lib/api/server-fetch';
import { ReviewForm } from './review-form';
import type { MyReview } from './types';

export async function BookingReview({ bookingId, status }: { bookingId: string; status: string }) {
  if (status === 'CONFIRMED') {
    return (
      <Card>
        <CardTitle>Your review</CardTitle>
        <p className="mt-2 text-sm text-muted">You can rate this hotel once your stay is completed, after the check-out date.</p>
      </Card>
    );
  }
  if (status !== 'COMPLETED') return null;

  const { review } = await serverFetch<MyReview>(`/hotel-bookings/${bookingId}/review`);
  return (
    <Card>
      <CardTitle>{review ? 'Your review' : 'How was your stay?'}</CardTitle>
      <div className="mt-3">
        <ReviewForm bookingId={bookingId} review={review} />
      </div>
    </Card>
  );
}
