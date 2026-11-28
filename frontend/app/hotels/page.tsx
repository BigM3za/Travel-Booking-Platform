// Owner: Member 5. /hotels: hotel search (HTL-11, HTL-12). Rendering: SSR (docs/frontend/rendering.md).
// The search lives in the URL (A-66 names), so every search is a server render of a shareable link: results are
// always fresh (free rooms change with every booking, so they can't be cached), they work without JavaScript, and
// search engines see real content. The data is public, so it is fetched without the visitor's cookies
// (publicFetch, uncached); only the search card runs in the browser.
import type { Metadata } from 'next';
import { PageContainer, PageHeader } from '@/components/layout/page';
import { ButtonLink } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ErrorState } from '@/components/ui/error-state';
import { DateOnly } from '@/components/ui/format';
import { EmptyState } from '@/components/ui/states';
import { HotelResults } from '@/components/hotels/hotel-results';
import { HotelSearchForm } from '@/components/hotels/hotel-search-form';
import { placeName } from '@/components/hotels/place';
import { hasDestination, hasStayDates, hotelResultsHref, hotelSearchQuery, readHotelSearch } from '@/components/hotels/search-params';
import type { HotelSearchPage } from '@/components/hotels/types';
import { errorMessage, isApiError, type ApiError } from '@/lib/api/errors';
import { publicFetch } from '@/lib/api/public-fetch';

export async function generateMetadata({ searchParams }: PageProps<'/hotels'>): Promise<Metadata> {
  const state = readHotelSearch(await searchParams);
  const place = await placeName(state.cityId, state.countryCode);
  return {
    title: place ? `Hotels in ${place}` : 'Hotels',
    description: place
      ? `Hotels in ${place} with free rooms for your dates: compare prices per night, star class and guest ratings, then book securely.`
      : 'Search hotels by destination and dates: compare prices per night, star class and guest ratings, then book securely.',
  };
}

/** The backend's reason: its field messages when it names fields (the form also shows them in place), else its message. */
function searchErrorText(error: ApiError): string {
  const messages = Object.values(error.fieldErrors).flat();
  return messages.length > 0 ? messages.join(' ') : errorMessage(error);
}

export default async function HotelsPage({ searchParams }: PageProps<'/hotels'>) {
  const params = await searchParams;
  const state = readHotelSearch(params);
  const place = await placeName(state.cityId, state.countryCode);

  // HTL-11 searches "by city or country", so the backend needs a destination as well as both dates.
  const ready = hasDestination(state) && hasStayDates(state);
  let results: HotelSearchPage | undefined;
  let searchError: ApiError | undefined; // a refused search, shown next to the form
  if (ready) {
    try {
      results = await publicFetch<HotelSearchPage>('/hotels/search', { query: hotelSearchQuery(state) });
    } catch (error) {
      // A search the backend refuses (past dates, an unknown city, too many rooms...) is shown next to the form;
      // anything else (backend down) goes to the error page with "Try again".
      if (isApiError(error) && (error.status === 400 || error.status === 404)) searchError = error;
      else throw error;
    }
  }

  const clearFilters = hotelResultsHref('/hotels', { ...state, minPrice: undefined, maxPrice: undefined, minRating: undefined, page: 1 });
  const filtered = state.minPrice !== undefined || state.maxPrice !== undefined || state.minRating !== undefined;

  return (
    <PageContainer>
      <PageHeader
        title={place ? `Hotels in ${place}` : 'Hotels'}
        description={
          state.checkIn && state.checkOut ? (
            <>
              <DateOnly value={state.checkIn} /> to <DateOnly value={state.checkOut} /> · {state.guests}{' '}
              {state.guests === 1 ? 'guest' : 'guests'} · {state.rooms} {state.rooms === 1 ? 'room' : 'rooms'}
            </>
          ) : (
            'Find hotels with free rooms for your dates.'
          )
        }
      />

      <div className="grid gap-6 lg:grid-cols-[20rem_minmax(0,1fr)] lg:items-start">
        <Card className="lg:sticky lg:top-4">
          {/* The key resets the form when the URL changes (back/forward, a page link). */}
          <HotelSearchForm key={JSON.stringify(state)} initial={state} serverErrors={searchError?.fieldErrors} />
        </Card>

        <section aria-label="Search results">
          {!ready ? (
            <EmptyState
              title={hasDestination(state) ? 'Choose your dates' : 'Choose where and when'}
              description="Pick a country (and a city if you like) and your check-in and check-out dates to see the hotels with free rooms."
            />
          ) : searchError ? (
            <ErrorState title="We couldn't run this search" message={searchErrorText(searchError)} retry={false} />
          ) : (
            results && (
              <HotelResults
                data={results}
                pathname="/hotels"
                searchParams={params}
                stay={{ checkIn: state.checkIn!, checkOut: state.checkOut!, guests: state.guests, rooms: state.rooms }}
                emptyAction={
                  filtered ? (
                    <ButtonLink href={clearFilters} variant="secondary">
                      Remove the price and rating filters
                    </ButtonLink>
                  ) : undefined
                }
              />
            )
          )}
        </section>
      </div>
    </PageContainer>
  );
}
