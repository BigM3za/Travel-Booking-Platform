// Owner: Member 5. Hotel types for the frontend, mirroring the backend DTOs (Swagger: /api/docs, tag Hotels).
// Every `_id` arrives as `id` (Member 1's API helpers normalise it).
import type { Paginated } from '@/lib/api/types';

/** One result of GET /api/hotels/search (HTL-11, HTL-12). */
export interface HotelSearchResult {
  id: string;
  name: string;
  address: string;
  cityId: string;
  countryCode: string;
  starClass: number;
  amenities: string[];
  /** First photo, or null. */
  imageUrl: string | null;
  /** null while unrated (HTL-24). */
  ratingAvg: number | null;
  ratingCount: number;
  /** Price per night of the cheapest room that fits the party (A-504). */
  pricePerNight: number;
  nights: number;
  /** Rooms free for the whole stay. */
  freeRooms: number;
  currency: string;
}

export type HotelSearchPage = Paginated<HotelSearchResult>;

export interface HotelImage {
  id: string;
  url: string;
  originalName: string;
}

/** HTL-10: the refund percentage when cancelling at least `daysBefore` days before check-in. */
export interface CancellationTier {
  daysBefore: number;
  refundPercent: number;
}

export interface HotelPolicies {
  checkInTime: string;
  checkOutTime: string;
  cancellationTiers: CancellationTier[];
}

export interface Room {
  id: string;
  name: string;
  type: string;
  beds: number;
  maxOccupancy: number;
  pricePerNight: number;
  isActive: boolean;
}

/** HTL-15: a room free for the whole stay, with the total for the stay. */
export interface AvailableRoom {
  id: string;
  name: string;
  type: string;
  beds: number;
  maxOccupancy: number;
  pricePerNight: number;
  totalPrice: number;
}

/** HTL-24: a review as GET /api/hotels/:id and GET /api/hotels/:id/reviews return it. */
export interface Review {
  id: string;
  hotelId: string;
  bookingId: string;
  /** The author: the Report button is hidden on the user's own review (GEN-09). */
  userId: string;
  rating: number;
  text: string;
  authorName: string;
  /** Hidden by an admin (GEN-10): only its author and admins see it. */
  isHidden: boolean;
  createdAt: string;
  updatedAt: string;
}

/** GET /api/hotels/:id/reviews: the page envelope plus the hotel's average and count. */
/** GET /api/hotel-bookings/:id/review (HTL-23): the traveller's review of that reservation, or null. */
export interface MyReview {
  review: Review | null;
}

export interface HotelReviewsPage extends Paginated<Review> {
  ratingAvg: number | null;
  ratingCount: number;
}

/** GET /api/hotels/:id (HTL-02), with availableRooms only when checkIn and checkOut were sent. */
export interface HotelDetails {
  id: string;
  name: string;
  address: string;
  cityId: string;
  countryCode: string;
  description: string;
  images: HotelImage[];
  starClass: number;
  amenities: string[];
  policies: HotelPolicies;
  ratingAvg: number | null;
  ratingCount: number;
  /** false = deactivated by an admin; only admins and the hotel's moderator can open it then. */
  isActive: boolean;
  rooms: Room[];
  /** The 5 newest visible reviews. */
  reviews: Review[];
  availableRooms?: AvailableRoom[];
}
