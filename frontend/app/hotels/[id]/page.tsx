// Owner: Member 5. /hotels/[id]: hotel details (HTL-02), the rooms free for a stay (HTL-15) and the reviews
// (HTL-24). Rendering: SSR (docs/frontend/rendering.md). Free rooms change with every booking, so the page is
// rendered for each request, with the stay in the URL (?checkIn=…&checkOut=…&guests=2) so it can be shared.
// It uses serverFetch (the visitor's cookies), because what the backend returns depends on who asks: a deactivated
// hotel is visible only to admins and its moderator, and a hidden review only to its author.
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { PageContainer, PageHeader } from '@/components/layout/page';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Card, CardTitle } from '@/components/ui/card';
import { DateOnly, Money } from '@/components/ui/format';
import { EmptyState } from '@/components/ui/states';
import { AvailableRooms } from '@/components/hotels/available-rooms';
import { RatingSummary, Stars } from '@/components/hotels/hotel-bits';
import { HotelGallery } from '@/components/hotels/hotel-gallery';
import { HotelReviews } from '@/components/hotels/hotel-reviews';
import { cityName, countryName } from '@/components/hotels/place';
import { describeTiers, hotelResultsHref, readStay } from '@/components/hotels/search-params';
import { StayForm } from '@/components/hotels/stay-form';
import type { HotelDetails, HotelReviewsPage } from '@/components/hotels/types';
import { isApiError } from '@/lib/api/errors';
import { readListParams } from '@/lib/api/pagination';
import { serverFetch } from '@/lib/api/server-fetch';

/** A MongoDB id. Anything else can't be a hotel, so it is a 404 without asking the backend. */
const HOTEL_ID = /^[a-f0-9]{24}$/i;
const REVIEWS_PER_PAGE = 5;

/**
 * The hotel, with the rooms free for the stay when there is one. A stay the backend refuses (a past check-in,
 * say) still shows the hotel: the error appears in the rooms section instead. cache() shares one request between
 * generateMetadata and the page.
 */
const loadHotel = cache(async (id: string, checkIn?: string, checkOut?: string) => {
  if (!HOTEL_ID.test(id)) notFound();
  try {
    const hotel = await serverFetch<HotelDetails>(`/hotels/${id}`, { query: { checkIn, checkOut }, notFoundOn404: true });
    return { hotel, stayError: undefined };
  } catch (error) {
    if (!checkIn || !isApiError(error) || error.status !== 400) throw error;
    const hotel = await serverFetch<HotelDetails>(`/hotels/${id}`, { notFoundOn404: true });
    return { hotel, stayError: error.message };
  }
});

function summary(hotel: HotelDetails, place: string): string {
  const text = hotel.description.replace(/\s+/g, ' ').trim();
  const intro = `${hotel.starClass}-star hotel in ${place}.`;
  const full = text ? `${intro} ${text}` : `${intro} See the photos, amenities, policies and reviews, and book a room.`;
  return full.length > 160 ? `${full.slice(0, 157).trimEnd()}…` : full;
}

export async function generateMetadata({ params, searchParams }: PageProps<'/hotels/[id]'>): Promise<Metadata> {
  const { id } = await params;
  const stay = readStay(await searchParams);
  const { hotel } = await loadHotel(id, stay?.checkIn, stay?.checkOut);
  const [city, country] = await Promise.all([cityName(hotel.cityId), countryName(hotel.countryCode)]);
  const place = [city ?? hotel.cityId, country ?? hotel.countryCode].join(', ');
  return {
    title: hotel.name,
    description: summary(hotel, place),
    // A deactivated hotel is only shown to staff: keep it out of search engines.
    robots: hotel.isActive ? undefined : { index: false },
  };
}

export default async function HotelPage({ params, searchParams }: PageProps<'/hotels/[id]'>) {
  const { id } = await params;
  const query = await searchParams;
  const stay = readStay(query);
  const { page } = readListParams(query);

  const [{ hotel, stayError }, reviews] = await Promise.all([
    loadHotel(id, stay?.checkIn, stay?.checkOut),
    serverFetch<HotelReviewsPage>(`/hotels/${id}/reviews`, {
      query: { page, limit: REVIEWS_PER_PAGE },
      notFoundOn404: true,
    }),
  ]);
  const [city, country] = await Promise.all([cityName(hotel.cityId), countryName(hotel.countryCode)]);
  const backToResults = hotelResultsHref('/hotels', {
    cityId: hotel.cityId,
    checkIn: stay?.checkIn,
    checkOut: stay?.checkOut,
    guests: stay?.guests,
    rooms: stay?.rooms,
  });
  const activeRooms = hotel.rooms.filter((r) => r.isActive);

  return (
    <PageContainer>
      <Link href={backToResults} className="mb-4 inline-block text-sm text-primary hover:underline">
        ← Hotels in {city ?? hotel.cityId}
      </Link>

      <PageHeader
        title={hotel.name}
        description={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <Stars count={hotel.starClass} />
            <span>
              {hotel.address} · {city ?? hotel.cityId}, {country ?? hotel.countryCode}
            </span>
          </span>
        }
        actions={
          <a href="#reviews" className="no-underline">
            <RatingSummary ratingAvg={hotel.ratingAvg} ratingCount={hotel.ratingCount} />
          </a>
        }
      />

      {!hotel.isActive && (
        <Alert tone="warning" className="mb-6">
          This hotel is deactivated. Only admins and its moderator can see this page, and it doesn&apos;t appear in search.
        </Alert>
      )}

      <HotelGallery name={hotel.name} images={hotel.images} />

      <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
        <div className="space-y-10">
          {hotel.description && (
            <section aria-labelledby="about">
              <h2 id="about" className="mb-2 text-xl font-semibold">
                About
              </h2>
              <p className="whitespace-pre-line break-words text-foreground">{hotel.description}</p>
            </section>
          )}

          {hotel.amenities.length > 0 && (
            <section aria-labelledby="amenities">
              <h2 id="amenities" className="mb-3 text-xl font-semibold">
                Amenities
              </h2>
              <ul className="flex flex-wrap gap-2">
                {hotel.amenities.map((a) => (
                  <li key={a}>
                    <Badge>{a}</Badge>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section aria-labelledby="rooms-title" id="rooms" className="scroll-mt-4 space-y-4">
            <div>
              <h2 id="rooms-title" className="text-xl font-semibold">
                {stay ? 'Rooms free for your stay' : 'Rooms'}
              </h2>
              {stay && !stayError && (
                <p className="text-sm text-muted">
                  <DateOnly value={stay.checkIn} /> to <DateOnly value={stay.checkOut} />
                  {stay.guests ? ` · ${stay.guests} ${stay.guests === 1 ? 'guest' : 'guests'}` : ''}
                </p>
              )}
            </div>
            <Card>
              {/* The key resets the form when the URL changes (back/forward). */}
              <StayForm key={`${stay?.checkIn}-${stay?.checkOut}-${stay?.guests}`} hotelId={hotel.id} stay={stay} />
            </Card>

            {stayError ? (
              <Alert tone="danger">{stayError}</Alert>
            ) : stay && hotel.availableRooms ? (
              <AvailableRooms hotelId={hotel.id} stay={stay} rooms={hotel.availableRooms} />
            ) : activeRooms.length === 0 ? (
              <EmptyState title="No rooms listed yet" description="This hotel hasn't added its rooms yet." />
            ) : (
              <div className="space-y-2">
                <p className="text-sm text-muted">Choose your dates to see which of these rooms are free and the price of your stay.</p>
                <ul className="divide-y divide-border rounded-lg border border-border bg-surface">
                  {activeRooms.map((room) => (
                    <li key={room.id} className="flex flex-col gap-1 p-4 sm:flex-row sm:justify-between">
                      <span>
                        <span className="block font-medium">{room.name}</span>
                        <span className="block text-sm text-muted">
                          {room.type} · {room.beds} {room.beds === 1 ? 'bed' : 'beds'} · sleeps up to {room.maxOccupancy}
                        </span>
                      </span>
                      <span className="text-sm">
                        <Money amount={room.pricePerNight} /> <span className="text-muted">/ night</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          <section aria-labelledby="reviews-title" id="reviews" className="scroll-mt-4">
            <h2 id="reviews-title" className="mb-3 text-xl font-semibold">
              Reviews
            </h2>
            <HotelReviews data={reviews} pathname={`/hotels/${hotel.id}`} searchParams={query} />
          </section>
        </div>

        <aside className="space-y-4 lg:sticky lg:top-4" aria-label="Hotel policies">
          <Card>
            <CardTitle>Check-in and check-out</CardTitle>
            <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
              <div>
                <dt className="text-muted">Check-in from</dt>
                <dd className="text-lg font-semibold">{hotel.policies.checkInTime}</dd>
              </div>
              <div>
                <dt className="text-muted">Check-out by</dt>
                <dd className="text-lg font-semibold">{hotel.policies.checkOutTime}</dd>
              </div>
            </dl>
            <p className="mt-2 text-xs text-subtle">Local time at the hotel.</p>
          </Card>
          <Card>
            <CardTitle>Cancellation policy</CardTitle>
            <ul className="mt-3 space-y-1.5 text-sm">
              {describeTiers(hotel.policies.cancellationTiers).map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
            <p className="mt-2 text-xs text-subtle">The policy in force when you book is the one that applies to your booking.</p>
          </Card>
        </aside>
      </div>
    </PageContainer>
  );
}
