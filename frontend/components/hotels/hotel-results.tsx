// Owner: Member 5. HTL-11, HTL-12: the hotel search results, one page at a time (GEN-05). Server-compatible, so
// /hotels renders it on the server. Embeddable (ITN-25, Member 7):
//
//   <HotelResults data={page} pathname={`/itineraries/${id}`} searchParams={params}
//                 stay={{ checkIn: group.checkIn, checkOut: group.checkOut, guests: 2 }} />
//
// Each hotel links to its page with the stay, so that page lists the rooms free for it.
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { ButtonLink } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Money } from '@/components/ui/format';
import { Pagination } from '@/components/ui/pagination';
import { EmptyState } from '@/components/ui/states';
import type { SearchParams } from '@/lib/api/pagination';
import { HotelPhoto, RatingSummary, Stars } from './hotel-bits';
import { hotelPageHref, type Stay } from './search-params';
import type { HotelSearchPage } from './types';

export function HotelResults({
  data,
  pathname,
  searchParams,
  stay,
  emptyAction,
}: {
  data: HotelSearchPage;
  /** The page the results are on, for the page links. */
  pathname: string;
  searchParams: SearchParams | URLSearchParams;
  /** Carried to each hotel's page. */
  stay?: Stay;
  /** Shown under the empty state, e.g. a link that clears the filters. */
  emptyAction?: ReactNode;
}) {
  if (data.total === 0) {
    return (
      <EmptyState
        title="No hotels with free rooms"
        description="No hotel there has enough free rooms for the whole stay. Try other dates, fewer rooms, or remove a filter."
        action={emptyAction}
      />
    );
  }

  const first = (data.page - 1) * data.limit + 1;
  const last = first + data.items.length - 1;

  return (
    <div>
      <p className="mb-3 text-sm text-muted" aria-live="polite">
        {data.total} {data.total === 1 ? 'hotel' : 'hotels'} found
        {data.totalPages > 1 && ` · showing ${first}–${last}`}
      </p>
      <ul className="space-y-4">
        {data.items.map((hotel) => (
          <li key={hotel.id}>
            <Card className="overflow-hidden p-0">
              <div className="flex flex-col sm:flex-row">
                <HotelPhoto url={hotel.imageUrl} alt={hotel.name} className="h-44 w-full sm:h-auto sm:w-56 sm:shrink-0" />
                <div className="flex flex-1 flex-col gap-3 p-4 sm:flex-row sm:justify-between">
                  <div className="min-w-0 space-y-1.5">
                    <h2 className="text-lg font-semibold leading-snug">
                      <Link href={hotelPageHref(hotel.id, stay)} className="hover:underline">
                        {hotel.name}
                      </Link>
                    </h2>
                    <Stars count={hotel.starClass} className="text-sm" />
                    <p className="text-sm text-muted">{hotel.address}</p>
                    <RatingSummary ratingAvg={hotel.ratingAvg} ratingCount={hotel.ratingCount} />
                    {hotel.amenities.length > 0 && (
                      <ul className="flex flex-wrap gap-1.5 pt-1" aria-label="Amenities">
                        {hotel.amenities.slice(0, 4).map((a) => (
                          <li key={a}>
                            <Badge>{a}</Badge>
                          </li>
                        ))}
                        {hotel.amenities.length > 4 && (
                          <li className="text-xs text-subtle">+{hotel.amenities.length - 4} more</li>
                        )}
                      </ul>
                    )}
                  </div>
                  <div className="flex shrink-0 flex-row items-end justify-between gap-3 sm:flex-col sm:items-end sm:text-right">
                    <div>
                      <p className="text-xs text-muted">from</p>
                      <p className="text-xl font-semibold">
                        <Money amount={hotel.pricePerNight} currency={hotel.currency} />
                      </p>
                      <p className="text-xs text-muted">per night</p>
                      <p className="mt-1 text-sm">
                        <Money amount={hotel.pricePerNight * hotel.nights} currency={hotel.currency} /> for {hotel.nights}{' '}
                        {hotel.nights === 1 ? 'night' : 'nights'}
                      </p>
                      <p className="text-xs text-success">
                        {hotel.freeRooms} {hotel.freeRooms === 1 ? 'room' : 'rooms'} free
                      </p>
                    </div>
                    <ButtonLink href={hotelPageHref(hotel.id, stay)} aria-label={`See rooms at ${hotel.name}`}>
                      See rooms
                    </ButtonLink>
                  </div>
                </div>
              </div>
            </Card>
          </li>
        ))}
      </ul>
      <Pagination page={data.page} totalPages={data.totalPages} pathname={pathname} searchParams={searchParams} label="Result pages" />
    </div>
  );
}
