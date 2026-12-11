// Owner: Member 4. FLT-23, FLT-25, FLT-26, PAY-03: one of the traveller's flight bookings with payment and
// refund status, the e-ticket and cancellation with a refund preview. SSR + Client: the booking is private and
// read with the user's cookies on every request; the e-ticket and cancel buttons are client islands.
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ButtonLink } from '@/components/ui/button';
import { PageContainer, PageHeader } from '@/components/layout/page';
import { serverFetch } from '@/lib/api/server-fetch';
import { requireRole } from '@/lib/auth/current-user';
import { loadAirportZones } from '@/components/flight-bookings/airport-zones';
import { FlightBookingDetails } from '@/components/flight-bookings/flight-booking-details';
import { bookingDetailsHref, type BookingDetail } from '@/components/flight-bookings/booking-utils';

export const metadata: Metadata = { title: 'Flight booking details' };

export default async function FlightBookingDetailsPage({ params }: PageProps<'/bookings/flights/[id]'>) {
  // Travellers only: guests go to /login?returnTo=..., admins and moderators to /forbidden.
  await requireRole('USER');

  const { id } = await params;
  // A malformed id would be a 400 from the backend; show the same "not found" as a missing booking.
  if (!/^[a-f\d]{24}$/i.test(id)) notFound();

  // Another user's booking is a 404 too (owner-only endpoint), so nobody learns that it exists.
  const [booking, zones] = await Promise.all([
    serverFetch<BookingDetail>(`/flight-bookings/${encodeURIComponent(id)}`, { notFoundOn404: true }),
    loadAirportZones(),
  ]);

  return (
    <PageContainer>
      <PageHeader
        title="Flight booking"
        description="Your flights, travellers, payment and refund. Times are in each airport's local time."
        actions={
          <ButtonLink href="/bookings/flights" variant="secondary">
            All flight bookings
          </ButtonLink>
        }
      />
      <FlightBookingDetails booking={booking} zones={zones} now={new Date()} returnTo={bookingDetailsHref(booking.id)} />
    </PageContainer>
  );
}
