// Owner: Member 5. HTL-01: the hotel moderator's home, where login sends them (this page fixes the 404 after login).
// SSR: the hotel is private data read with the moderator's cookies on every request. It is the ONE hotel assigned
// to the account (requireModerator), never taken from the URL; the backend checks the assignment again.
import type { Metadata } from 'next';
import { RatingSummary, Stars } from '@/components/hotels/hotel-bits';
import { loadMyHotel } from '@/components/hotels/manage/load-hotel';
import { MAX_HOTEL_PHOTOS } from '@/components/hotels/manage/manage-utils';
import { PageContainer, PageHeader } from '@/components/layout/page';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { ButtonLink } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/card';
import { ErrorState } from '@/components/ui/error-state';

export const metadata: Metadata = { title: 'Hotel dashboard' };

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export default async function HotelHomePage() {
  const result = await loadMyHotel();
  if (!result.hotel) {
    return (
      <PageContainer>
        <PageHeader title="Hotel dashboard" />
        <ErrorState title="We couldn't load your hotel" message={result.message} />
      </PageContainer>
    );
  }
  const hotel = result.hotel;
  const active = hotel.rooms.filter((r) => r.isActive).length;
  const inactive = hotel.rooms.length - active;
  const withoutDates = hotel.rooms.filter((r) => r.isActive && r.availabilityRanges.length === 0).length;

  const cards = [
    {
      title: 'Hotel profile',
      text: `Name, address, description, star class and amenities, and ${plural(hotel.images.length, 'photo')} of ${MAX_HOTEL_PHOTOS}.`,
      href: '/hotel/profile',
      action: 'Edit profile',
    },
    {
      title: 'Policies',
      text: `Check-in from ${hotel.policies.checkInTime}, check-out by ${hotel.policies.checkOutTime}, ${plural(hotel.policies.cancellationTiers.length, 'refund tier')}.`,
      href: '/hotel/policies',
      action: 'Edit policies',
    },
    {
      title: 'Rooms',
      text:
        hotel.rooms.length === 0
          ? 'No rooms yet. Add your first room so travellers can book it.'
          : `${plural(active, 'active room')}${inactive ? `, ${inactive} inactive` : ''}. Add rooms, edit them, and set when each can be booked.`,
      href: '/hotel/rooms',
      action: 'Manage rooms',
    },
    {
      title: 'Availability',
      text: 'See each room night by night: available, booked (with the reservation reference) or blocked.',
      href: '/hotel/availability',
      action: 'View availability',
    },
    {
      title: 'Reservations',
      text: "Your hotel's reservations with the guests' names.",
      href: '/hotel/reservations',
      action: 'View reservations',
    },
  ];

  return (
    <PageContainer>
      <PageHeader
        title={hotel.name}
        description={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <Stars count={hotel.starClass} />
            <RatingSummary ratingAvg={hotel.ratingAvg} ratingCount={hotel.ratingCount} />
            <Badge tone={hotel.isActive ? 'success' : 'danger'}>{hotel.isActive ? 'Active' : 'Inactive'}</Badge>
          </span>
        }
        actions={
          <ButtonLink href={`/hotels/${hotel.id}`} variant="secondary">
            See the public page
          </ButtonLink>
        }
      />

      {!hotel.isActive && (
        <Alert tone="warning" title="Your hotel is inactive" className="mb-6">
          It is hidden from search and its page is not public until an administrator reactivates it.
        </Alert>
      )}
      {hotel.rooms.length > 0 && withoutDates > 0 && (
        <Alert tone="info" title="Some rooms can't be booked yet" className="mb-6">
          {plural(withoutDates, 'active room')} {withoutDates === 1 ? 'has' : 'have'} no bookable dates. Open the room and add a date
          range.
        </Alert>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map((card) => (
          <Card key={card.href} className="flex flex-col gap-3">
            <CardTitle>{card.title}</CardTitle>
            <p className="flex-1 text-sm text-muted">{card.text}</p>
            <ButtonLink href={card.href} variant="secondary">
              {card.action}
            </ButtonLink>
          </Card>
        ))}
      </div>
    </PageContainer>
  );
}
