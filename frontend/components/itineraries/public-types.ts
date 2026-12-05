// Owner: Member 7. Public ITN-21 response shapes, normalized by lib/api/normalize.
import type { Itinerary } from './types';

export interface PublicItineraryAuthor {
  id: string;
  name: string;
}

export interface PublicItineraryListItem {
  id: string;
  title: string;
  countries: string[];
  startDate: string;
  dayCount: number;
  cityIds: string[];
  author: PublicItineraryAuthor;
  updatedAt: string;
}

export interface PublicItinerary extends Itinerary {
  author: PublicItineraryAuthor;
}
