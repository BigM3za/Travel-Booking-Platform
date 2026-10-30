// Every entity schema of the data model (docs/data-model.md), by model name.
import { Schema } from 'mongoose';
import { SessionSchema } from '../../src/accounts/schemas/session.schema';
import { UserSchema } from '../../src/accounts/schemas/user.schema';
import { AuditLogSchema } from '../../src/audit/schemas/audit-log.schema';
import { CommentSchema } from '../../src/blog/schemas/comment.schema';
import { LikeSchema } from '../../src/blog/schemas/like.schema';
import { PostSchema } from '../../src/blog/schemas/post.schema';
import { ExchangeRateSchema } from '../../src/exchange-rates/schemas/exchange-rate.schema';
import { FlightBookingSchema } from '../../src/flight-bookings/schemas/flight-booking.schema';
import { AirlineSchema } from '../../src/flights/schemas/airline.schema';
import { FlightSchema } from '../../src/flights/schemas/flight.schema';
import { HotelBookingSchema } from '../../src/hotel-bookings/schemas/hotel-booking.schema';
import { HotelSchema } from '../../src/hotels/schemas/hotel.schema';
import { ReviewSchema } from '../../src/hotels/schemas/review.schema';
import { RoomNightSchema } from '../../src/hotels/schemas/room-night.schema';
import { RoomSchema } from '../../src/hotels/schemas/room.schema';
import { ItinerarySchema } from '../../src/itineraries/schemas/itinerary.schema';
import { ReportSchema } from '../../src/moderation/schemas/report.schema';
import { NotificationSchema } from '../../src/notifications/schemas/notification.schema';
import { PaymentSchema } from '../../src/payments/schemas/payment.schema';
import { RefundSchema } from '../../src/payments/schemas/refund.schema';
import { WebhookEventSchema } from '../../src/payments/schemas/webhook-event.schema';
import { AirportSchema } from '../../src/reference-data/schemas/airport.schema';
import { AttractionSchema } from '../../src/reference-data/schemas/attraction.schema';
import { CitySchema } from '../../src/reference-data/schemas/city.schema';
import { CountrySchema } from '../../src/reference-data/schemas/country.schema';
import { CurrencySchema } from '../../src/reference-data/schemas/currency.schema';

export const ALL_SCHEMAS: Record<string, Schema> = {
  Country: CountrySchema,
  City: CitySchema,
  Airport: AirportSchema,
  Attraction: AttractionSchema,
  Currency: CurrencySchema,
  Notification: NotificationSchema,
  AuditLog: AuditLogSchema,
  ExchangeRate: ExchangeRateSchema,
  User: UserSchema,
  Session: SessionSchema,
  Airline: AirlineSchema,
  Flight: FlightSchema,
  FlightBooking: FlightBookingSchema,
  Hotel: HotelSchema,
  Room: RoomSchema,
  RoomNight: RoomNightSchema,
  Review: ReviewSchema,
  HotelBooking: HotelBookingSchema,
  Payment: PaymentSchema,
  Refund: RefundSchema,
  WebhookEvent: WebhookEventSchema,
  Itinerary: ItinerarySchema,
  Post: PostSchema,
  Comment: CommentSchema,
  Like: LikeSchema,
  Report: ReportSchema,
};
