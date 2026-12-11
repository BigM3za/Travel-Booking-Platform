// Owner: Member 6. HTL-16, HTL-18: book the rooms picked on Member 5's hotel page (A-507 hand-over:
// ?checkIn=…&checkOut=…&guests=N&roomIds=a,b). SSR + Client: the server reads the hotel and the rooms free for
// that stay on every request, so the page never offers a room someone else has just taken. The guests-per-room
// form and the hold run in the browser; after the hold the shared checkout shows the 10-minute countdown,
// the summary and the payment step.
import { PLATFORM_CURRENCY } from '@/lib/config/currency';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PageContainer, PageHeader } from '@/components/layout/page';
import { Alert } from '@/components/ui/alert';
import { ButtonLink } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/card';
import { DateOnly } from '@/components/ui/format';
import { EmptyState } from '@/components/ui/states';
import { ErrorState } from '@/components/ui/error-state';
import { describeTiers } from '@/components/checkout/checkout-utils';
import { matchPickedRooms, nightsBetween, readBookingRequest } from '@/components/hotel-bookings/booking-form-utils';
import { HotelBookingForm } from '@/components/hotel-bookings/hotel-booking-form';
import type { HotelDetails } from '@/components/hotels/types';
import { errorMessage, isApiError } from '@/lib/api/errors';
import { serverFetch } from '@/lib/api/server-fetch';
import { requireRole } from '@/lib/auth/current-user';

export const metadata: Metadata = { title: 'Book your rooms' };

const HOTEL_ID = /^[a-f0-9]{24}$/i;

export default async function HotelBookingPage({ params, searchParams }: PageProps<'/hotels/[id]/book'>) {
  // Only travellers book (the backend refuses other roles too). Guests go to /login?returnTo=… (proxy.ts).
  await requireRole('USER');
  const { id } = await params;
  if (!HOTEL_ID.test(id)) notFound();
  const request = readBookingRequest(await searchParams);

  if (!request) {
    return (
      <PageContainer width="narrow">
        <PageHeader title="Book your rooms" />
        <EmptyState
          title="Choose your dates and rooms first"
          description="Pick check-in and check-out dates and tick the rooms you want on the hotel page."
          action={<ButtonLink href={`/hotels/${id}`}>Back to the hotel</ButtonLink>}
        />
      </PageContainer>
    );
  }

  let hotel: HotelDetails;
  try {
    hotel = await serverFetch<HotelDetails>(`/hotels/${id}`, { query: { checkIn: request.checkIn, checkOut: request.checkOut } });
  } catch (error) {
    if (isApiError(error) && error.isNotFound) notFound();
    // e.g. a check-in in the past for the hotel's time zone: the backend's own message.
    return (
      <PageContainer width="narrow">
        <PageHeader title="Book your rooms" />
        <ErrorState title="We couldn't check these dates" message={errorMessage(error)} retry={false} />
        <ButtonLink href={`/hotels/${id}`} variant="secondary" className="mt-4">Back to the hotel</ButtonLink>
      </PageContainer>
    );
  }

  const { rooms, missing } = matchPickedRooms(request.roomIds, hotel.availableRooms);
  const nights = nightsBetween(request.checkIn, request.checkOut);
  const backHref = `/hotels/${id}?checkIn=${request.checkIn}&checkOut=${request.checkOut}&guests=${request.guests}`;

  return (
    <PageContainer>
      <PageHeader
        title={`Book ${hotel.name}`}
        description={
          <>
            <DateOnly value={request.checkIn} /> → <DateOnly value={request.checkOut} /> · {nights} night{nights === 1 ? '' : 's'}
          </>
        }
      />
      {missing.length > 0 && (
        <Alert tone="warning" title={rooms.length ? 'Some rooms are no longer free' : 'These rooms are no longer free'} className="mb-5">
          {missing.length} of the rooms you picked {missing.length === 1 ? 'was' : 'were'} booked or changed since you chose {missing.length === 1 ? 'it' : 'them'}.{' '}
          {rooms.length ? 'You can book the others below, or go back to pick again.' : 'Go back to the hotel to pick other rooms.'}
        </Alert>
      )}
      {rooms.length === 0 ? (
        <EmptyState title="No rooms to book" action={<ButtonLink href={backHref}>Back to the hotel</ButtonLink>} />
      ) : (
        <div className="grid gap-6 md:grid-cols-[1fr_minmax(0,20rem)]">
          <HotelBookingForm hotelId={id} request={request} rooms={rooms} currency={PLATFORM_CURRENCY} />
          <Card className="h-fit">
            <CardTitle>Good to know</CardTitle>
            <p className="mt-2 text-sm">Check-in from {hotel.policies.checkInTime}, check-out by {hotel.policies.checkOutTime} (hotel local time).</p>
            <h3 className="mt-3 text-sm font-semibold">Cancellation</h3>
            <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">
              {describeTiers(hotel.policies.cancellationTiers, 'check-in').map((line) => <li key={line}>{line}</li>)}
            </ul>
            <p className="mt-3 text-xs text-subtle">
              Holding keeps every room for you for 10 minutes while you pay. If the time runs out, the rooms are released and nothing is charged.
            </p>
          </Card>
        </div>
      )}
    </PageContainer>
  );
}
