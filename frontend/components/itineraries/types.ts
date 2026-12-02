// Owner: Member 7. Frontend shapes for the itinerary endpoints (ids are normalized by lib/api).

export type Visibility = 'PRIVATE' | 'PUBLIC';
export type BudgetCategory = 'FOOD' | 'ACCOMMODATION' | 'IN_CITY_TRANSPORT' | 'ACTIVITIES';

export interface MoneyValue {
  amount: number;
  currency: string;
}

export interface ItineraryImage {
  id: string;
  url: string;
  mimeType: string;
  sizeBytes: number;
  originalName: string;
}

export interface ItineraryActivity {
  id: string;
  name: string;
  description: string;
  time: string | null;
  cost: MoneyValue | null;
  images: ItineraryImage[];
}

export interface ItineraryBudgetEntry {
  id: string;
  category: BudgetCategory;
  amount: number;
  currency: string;
  description: string;
}

export interface ItineraryTransportCost {
  id: string;
  mode: string;
  fromCityId: string;
  toCityId: string;
  amount: number;
  currency: string;
  dayId: string;
  dayNumber?: number | null;
}

export interface ItineraryDay {
  id: string;
  dayNumber: number;
  date: string;
  cityId: string;
  notes: string;
  activities: ItineraryActivity[];
  budgets: ItineraryBudgetEntry[];
}

export interface ItineraryCityGroup {
  cityId: string;
  firstDay: number;
  lastDay: number;
  dayCount: number;
  startDate: string;
  endDate: string;
}

export interface Itinerary {
  id: string;
  ownerId: string;
  title: string;
  countries: string[];
  startDate: string;
  endDate: string | null;
  visibility: Visibility;
  isHidden: boolean;
  dayCount: number;
  clonedFrom: { itineraryId: string; authorId: string; authorName: string; title: string } | null;
  days: ItineraryDay[];
  cityGroups: ItineraryCityGroup[];
  transportCosts: ItineraryTransportCost[];
  createdAt: string;
  updatedAt: string;
}

export interface ItineraryListItem {
  id: string;
  title: string;
  countries: string[];
  startDate: string;
  dayCount: number;
  cityIds: string[];
  visibility: Visibility;
  isHidden: boolean;
  updatedAt: string;
}

export interface BudgetDaySummary {
  dayNumber: number;
  date: string;
  cityId: string;
  total: number;
  categories: { category: string; amount: number }[];
}

export interface ItineraryBudgetSummary {
  itineraryId: string;
  currency: string;
  total: number;
  rateDate: string | null;
  stale: boolean;
  categories: Record<string, number>;
  days: BudgetDaySummary[];
  cityGroups: { cityId: string; firstDay: number; lastDay: number; dayCount: number; subtotal: number }[];
}

