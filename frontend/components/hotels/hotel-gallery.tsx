// Owner: Member 5. HTL-02: the hotel's photos (up to 5, GEN-08). Server-compatible: plain images, the first one
// large. Phones scroll the rest sideways.
import { HotelPhoto } from './hotel-bits';
import type { HotelImage } from './types';

export function HotelGallery({ name, images }: { name: string; images: HotelImage[] }) {
  if (images.length === 0) return <HotelPhoto url={null} alt={name} className="h-56 w-full rounded-lg sm:h-72" />;
  const [first, ...rest] = images;
  return (
    <div className="grid gap-2 sm:grid-cols-[2fr_1fr]">
      <HotelPhoto url={first.url} alt={`${name}, photo 1 of ${images.length}`} className="h-56 w-full rounded-lg sm:h-80" />
      {rest.length > 0 && (
        <ul className="flex gap-2 overflow-x-auto sm:grid sm:grid-cols-2 sm:overflow-visible" aria-label="More photos">
          {rest.map((image, index) => (
            <li key={image.id} className="shrink-0">
              <HotelPhoto
                url={image.url}
                alt={`${name}, photo ${index + 2} of ${images.length}`}
                className="h-28 w-40 rounded-lg sm:h-[9.75rem] sm:w-full"
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
