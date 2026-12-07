// Owner: Member 5. HTL-01, GEN-08: the moderator edits the hotel profile and its photos. SSR + client: the server reads
// the hotel with the moderator's cookies on every request (never cached); the form and the photo manager run in the
// browser and refresh the page after a change. The hotel is the moderator's ONE hotel, never taken from the URL.
import type { Metadata } from 'next';
import { HotelPhotos } from '@/components/hotels/manage/hotel-photos';
import { HotelProfileForm } from '@/components/hotels/manage/hotel-profile-form';
import { loadMyHotel } from '@/components/hotels/manage/load-hotel';
import { PageContainer, PageHeader } from '@/components/layout/page';
import { ButtonLink } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/card';
import { ErrorState } from '@/components/ui/error-state';

export const metadata: Metadata = { title: 'Hotel profile' };

export default async function HotelProfilePage() {
  const result = await loadMyHotel();
  const actions = (
    <ButtonLink href="/hotel" variant="secondary">
      Back to dashboard
    </ButtonLink>
  );
  if (!result.hotel) {
    return (
      <PageContainer>
        <PageHeader title="Hotel profile" actions={actions} />
        <ErrorState title="We couldn't load your hotel" message={result.message} />
      </PageContainer>
    );
  }
  const hotel = result.hotel;

  return (
    <PageContainer>
      <PageHeader title="Hotel profile" description="Travellers see this on your hotel page and in search results." actions={actions} />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start">
        <Card className="space-y-4">
          <CardTitle>Details</CardTitle>
          <HotelProfileForm
            hotel={{
              id: hotel.id,
              name: hotel.name,
              address: hotel.address,
              countryCode: hotel.countryCode,
              cityId: hotel.cityId,
              description: hotel.description,
              starClass: hotel.starClass,
              amenities: hotel.amenities,
            }}
          />
        </Card>
        <Card className="space-y-4">
          <CardTitle>Photos</CardTitle>
          <HotelPhotos hotelId={hotel.id} hotelName={hotel.name} images={hotel.images} />
        </Card>
      </div>
    </PageContainer>
  );
}
