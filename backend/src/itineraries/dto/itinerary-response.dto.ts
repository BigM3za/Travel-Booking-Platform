// Owner: Member 7. Response shapes for Swagger (what itinerary-view.ts returns). Documentation only.
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { BudgetCategory, Visibility } from '../../common/enums';

export class MoneyDto {
  @ApiProperty({ example: 25 })
  amount: number;

  @ApiProperty({ example: 'EUR' })
  currency: string;
}

export class ImageDto {
  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60740' })
  _id: string;

  @ApiProperty({ example: '/uploads/3f1c2b7e-9d1a-4c55-8f0e-1a2b3c4d5e6f.jpg' })
  url: string;

  @ApiProperty({ example: 'image/jpeg' })
  mimeType: string;

  @ApiProperty({ example: 182044 })
  sizeBytes: number;

  @ApiProperty({ example: 'pyramids.jpg' })
  originalName: string;
}

export class ActivityDto {
  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60730' })
  _id: string;

  @ApiProperty({ example: 'Giza Pyramids tour' })
  name: string;

  @ApiProperty({ example: 'Guided tour with a camel ride.' })
  description: string;

  @ApiProperty({ example: '09:30', nullable: true })
  time: string | null;

  @ApiProperty({ type: MoneyDto, nullable: true })
  cost: MoneyDto | null;

  @ApiProperty({ type: [ImageDto] })
  images: ImageDto[];
}

export class BudgetEntryDto {
  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60750' })
  _id: string;

  @ApiProperty({ enum: BudgetCategory, example: BudgetCategory.FOOD })
  category: BudgetCategory;

  @ApiProperty({ example: 40 })
  amount: number;

  @ApiProperty({ example: 'EUR' })
  currency: string;

  @ApiProperty({ example: 'Dinner on the Nile' })
  description: string;
}

export class TransportCostDto {
  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60760' })
  _id: string;

  @ApiProperty({ example: 'Flight' })
  mode: string;

  @ApiProperty({ example: 'cairo' })
  fromCityId: string;

  @ApiProperty({ example: 'paris' })
  toCityId: string;

  @ApiProperty({ example: 320 })
  amount: number;

  @ApiProperty({ example: 'EUR' })
  currency: string;

  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60722', description: 'The day it belongs to (A-47).' })
  dayId: string;

  @ApiPropertyOptional({ example: 4, nullable: true, description: 'Number of that day (in itinerary responses).' })
  dayNumber?: number | null;
}

export class DayDto {
  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60720' })
  _id: string;

  @ApiProperty({ example: 1, description: 'Derived from the position (A-44).' })
  dayNumber: number;

  @ApiProperty({ example: '2026-12-20', description: 'startDate + (dayNumber - 1) days (A-44).' })
  date: string;

  @ApiProperty({ example: 'cairo' })
  cityId: string;

  @ApiProperty({ example: 'Arrive and rest.' })
  notes: string;

  @ApiProperty({ type: [ActivityDto] })
  activities: ActivityDto[];

  @ApiProperty({ type: [BudgetEntryDto] })
  budgets: BudgetEntryDto[];
}

export class CityGroupDto {
  @ApiProperty({ example: 'cairo' })
  cityId: string;

  @ApiProperty({ example: 1 })
  firstDay: number;

  @ApiProperty({ example: 3 })
  lastDay: number;

  @ApiProperty({ example: 3 })
  dayCount: number;

  @ApiProperty({ example: '2026-12-20' })
  startDate: string;

  @ApiProperty({ example: '2026-12-22' })
  endDate: string;
}

export class ClonedFromDto {
  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60700' })
  itineraryId: string;

  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60701' })
  authorId: string;

  @ApiProperty({ example: 'Sara Ali' })
  authorName: string;

  @ApiProperty({ example: 'Two weeks in Egypt and France' })
  title: string;
}

export class ItineraryDto {
  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60718' })
  _id: string;

  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60701' })
  ownerId: string;

  @ApiProperty({ example: 'Two weeks in Egypt and France' })
  title: string;

  @ApiProperty({ example: ['EG', 'FR'] })
  countries: string[];

  @ApiProperty({ example: '2026-12-20' })
  startDate: string;

  @ApiProperty({ example: '2026-12-24', nullable: true, description: 'Date of the last day; null without days.' })
  endDate: string | null;

  @ApiProperty({ enum: Visibility, example: Visibility.PRIVATE })
  visibility: Visibility;

  @ApiProperty({ example: false, description: 'Hidden by an admin (GEN-10).' })
  isHidden: boolean;

  @ApiProperty({ example: 5 })
  dayCount: number;

  @ApiProperty({ type: ClonedFromDto, nullable: true })
  clonedFrom: ClonedFromDto | null;

  @ApiProperty({ type: [DayDto] })
  days: DayDto[];

  @ApiProperty({ type: [CityGroupDto], description: 'ITN-09: consecutive days in the same city.' })
  cityGroups: CityGroupDto[];

  @ApiProperty({ type: [TransportCostDto] })
  transportCosts: TransportCostDto[];

  @ApiProperty({ example: '2026-11-01T10:00:00.000Z' })
  createdAt: Date;

  @ApiProperty({ example: '2026-11-02T08:30:00.000Z' })
  updatedAt: Date;
}

/** One row of GET /api/itineraries (ITN-03). */
export class ItineraryListItemDto {
  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60718' })
  _id: string;

  @ApiProperty({ example: 'Two weeks in Egypt and France' })
  title: string;

  @ApiProperty({ example: ['EG', 'FR'] })
  countries: string[];

  @ApiProperty({ example: '2026-12-20T00:00:00.000Z' })
  startDate: Date;

  @ApiProperty({ example: 5 })
  dayCount: number;

  @ApiProperty({ example: ['cairo', 'paris'] })
  cityIds: string[];

  @ApiProperty({ enum: Visibility, example: Visibility.PRIVATE })
  visibility: Visibility;

  @ApiProperty({ example: false })
  isHidden: boolean;

  @ApiProperty({ example: '2026-11-02T08:30:00.000Z' })
  updatedAt: Date;
}

export class AuthorDto {
  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60701' })
  id: string;

  @ApiProperty({ example: 'Eyad Nada' })
  name: string;
}

export class PublicItineraryListItemDto {
  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60718' })
  _id: string;

  @ApiProperty({ example: 'Two weeks in Egypt and France' })
  title: string;

  @ApiProperty({ example: ['EG', 'FR'] })
  countries: string[];

  @ApiProperty({ example: '2026-12-20' })
  startDate: string;

  @ApiProperty({ example: 5 })
  dayCount: number;

  @ApiProperty({ example: ['cairo', 'paris'] })
  cityIds: string[];

  @ApiProperty({ type: AuthorDto })
  author: AuthorDto;

  @ApiProperty({ example: '2026-11-02T08:30:00.000Z' })
  updatedAt: Date;
}

export class PublicItineraryDetailDto extends ItineraryDto {
  @ApiProperty({ type: AuthorDto })
  author: AuthorDto;
}

// ---------- Budget Summary (ITN-18, ITN-14, ITN-09) ----------

export class CategoryTotalDto {
  @ApiProperty({ example: 'FOOD' })
  category: string;

  @ApiProperty({ example: 120.5 })
  total: number;
}

export class DayCategoryTotalDto {
  @ApiProperty({ example: 'FOOD' })
  category: string;

  @ApiProperty({ example: 45.0 })
  amount: number;
}

export class DayBudgetSummaryDto {
  @ApiProperty({ example: 1 })
  dayNumber: number;

  @ApiProperty({ example: '2026-12-20' })
  date: string;

  @ApiProperty({ example: 'cairo' })
  cityId: string;

  @ApiProperty({ example: 95.0 })
  total: number;

  @ApiProperty({ type: [DayCategoryTotalDto] })
  categories: DayCategoryTotalDto[];
}

export class CityGroupBudgetSummaryDto {
  @ApiProperty({ example: 'cairo' })
  cityId: string;

  @ApiProperty({ example: 1 })
  firstDay: number;

  @ApiProperty({ example: 3 })
  lastDay: number;

  @ApiProperty({ example: 3 })
  dayCount: number;

  @ApiProperty({ example: 285.0 })
  subtotal: number;
}

export class BudgetSummaryDto {
  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60718' })
  itineraryId: string;

  @ApiProperty({ example: 'EUR' })
  currency: string;

  @ApiProperty({ example: 850.5, description: 'Overall budget total converted to target currency (ITN-18)' })
  total: number;

  @ApiProperty({ example: '2026-11-01', nullable: true, description: 'Rate date from FXRatesAPI or cache (ITN-18)' })
  rateDate: string | null;

  @ApiProperty({ example: false, description: 'True when external API is down and older cached rates are used (A-28)' })
  stale: boolean;

  @ApiProperty({
    example: { FOOD: 200, ACCOMMODATION: 400, IN_CITY_TRANSPORT: 50, ACTIVITIES: 100, INTERCITY_TRANSPORT: 100.5 },
  })
  categories: Record<string, number>;

  @ApiProperty({ type: [DayBudgetSummaryDto], description: 'Daily breakdown (ITN-14)' })
  days: DayBudgetSummaryDto[];

  @ApiProperty({ type: [CityGroupBudgetSummaryDto], description: 'City group subtotals (ITN-09)' })
  cityGroups: CityGroupBudgetSummaryDto[];
}

