'use client';
// Owner: Member 5. HTL-01, GEN-08: the hotel's photos, at most 5 (JPG or PNG, up to 5 MB each). Upload uses Member 1's
// <ImageUpload> (POST /api/hotels/:id/images, field "image"); deleting asks first (GEN-03). The backend enforces the
// limit atomically (409 IMAGE_LIMIT_REACHED), so two uploads at once can't make a sixth photo.
import { useRouter } from 'next/navigation';
import { ConfirmButton } from '@/components/ui/confirm-dialog';
import { ImageUpload } from '@/components/ui/image-upload';
import { apiClient } from '@/lib/api/api-client';
import { HotelPhoto } from '../hotel-bits';
import type { HotelImage } from '../types';
import { MAX_HOTEL_PHOTOS } from './manage-utils';

export function HotelPhotos({ hotelId, hotelName, images }: { hotelId: string; hotelName: string; images: HotelImage[] }) {
  const router = useRouter();
  const full = images.length >= MAX_HOTEL_PHOTOS;

  return (
    <div className="space-y-4">
      {images.length === 0 ? (
        <p className="rounded-md border border-dashed border-border-strong px-4 py-6 text-center text-sm text-muted">
          No photos yet. Travellers see the first photo in search results.
        </p>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {images.map((image, index) => (
            <li key={image.id} className="space-y-2">
              <HotelPhoto url={image.url} alt={`${hotelName}, photo ${index + 1}`} className="aspect-[4/3] w-full rounded-md" />
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-muted">{index === 0 ? 'Main photo' : `Photo ${index + 1}`}</span>
                <ConfirmButton
                  size="sm"
                  title="Delete this photo?"
                  description="It is removed from your hotel page and search results."
                  confirmLabel="Delete photo"
                  successMessage="Photo deleted"
                  onConfirm={async () => {
                    await apiClient.delete(`/hotels/${hotelId}/images/${image.id}`);
                    router.refresh();
                  }}
                >
                  Delete<span className="sr-only"> photo {index + 1}</span>
                </ConfirmButton>
              </div>
            </li>
          ))}
        </ul>
      )}
      <p className="text-sm text-muted">
        {images.length} of {MAX_HOTEL_PHOTOS} photos.
      </p>
      {full ? (
        <p className="text-sm text-muted">Delete a photo to add another one.</p>
      ) : (
        <ImageUpload
          endpoint={`/hotels/${hotelId}/images`}
          label="Add a photo"
          hint={`You can add ${MAX_HOTEL_PHOTOS - images.length} more.`}
          buttonLabel="Upload photo"
          successMessage="Photo added"
          onUploaded={() => router.refresh()}
        />
      )}
    </div>
  );
}
