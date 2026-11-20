// Owner: Member 1. Every entity schema of the data model (docs/data-model.md), keyed by model name.
// The app registers these through each feature module; the seed and the schema tests use this map
// to register them on a plain Mongoose connection.
import { Connection, Model, Schema } from 'mongoose';
import { SessionSchema } from '../accounts/schemas/session.schema';
import { UserSchema } from '../accounts/schemas/user.schema';
import { AuditLogSchema } from '../audit/schemas/audit-log.schema';
import { CommentSchema } from '../blog/schemas/comment.schema';
import { LikeSchema } from '../blog/schemas/like.schema';
import { PostSchema } from '../blog/schemas/post.schema';
import { ExchangeRateSchema } from '../exchange-rates/schemas/exchange-rate.schema';
import { FlightBookingSchema } from '../flight-bookings/schemas/flight-booking.schema';
import { AirlineSchema } from '../flights/schemas/airline.schema';
import { FlightSchema } from '../flights/schemas/flight.schema';
import { HotelBookingSchema } from '../hotel-bookings/schemas/hotel-booking.schema';
import { HotelSchema } from '../hotels/schemas/hotel.schema';
import { ReviewSchema } from '../hotels/schemas/review.schema';
import { RoomNightSchema } from '../hotels/schemas/room-night.schema';
import { RoomSchema } from '../hotels/schemas/room.schema';
import { ItinerarySchema } from '../itineraries/schemas/itinerary.schema';
import { ReportSchema } from '../moderation/schemas/report.schema';
import { NotificationSchema } from '../notifications/schemas/notification.schema';
import { PaymentSchema } from '../payments/schemas/payment.schema';
import { RefundSchema } from '../payments/schemas/refund.schema';
import { WebhookEventSchema } from '../payments/schemas/webhook-event.schema';
import { AirportSchema } from '../reference-data/schemas/airport.schema';
import { AttractionSchema } from '../reference-data/schemas/attraction.schema';
import { CitySchema } from '../reference-data/schemas/city.schema';
import { CountrySchema } from '../reference-data/schemas/country.schema';
import { CurrencySchema } from '../reference-data/schemas/currency.schema';

export const ALL_SCHEMAS = {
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
} satisfies Record<string, Schema>;

export type ModelName = keyof typeof ALL_SCHEMAS;

/** Returns the model on this connection, registering it first if needed. */
export function getModel(connection: Connection, name: ModelName): Model<any> {
  return (connection.models[name] as Model<any> | undefined) ?? (connection.model(name, ALL_SCHEMAS[name]) as unknown as Model<any>);
}
