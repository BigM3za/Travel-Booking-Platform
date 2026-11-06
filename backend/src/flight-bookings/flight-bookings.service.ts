import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { DEFAULT_PAGE_SIZE } from '../common/constants';
import { Paginated } from '../common/dto/paginated.dto';
import { BookingStatus } from '../common/enums';
import { parseSort } from '../common/pagination';
import { FlightBookingDetailDto, FlightBookingListItemDto, FlightBookingListQueryDto } from './dto/flight-booking.dto';
import { BookingGroup, groupFlightBooking } from './rules';
import { FlightBooking, FlightBookingDocument } from './schemas/flight-booking.schema';

type BookingRead = FlightBooking & { _id: Types.ObjectId };

@Injectable()
export class FlightBookingsService {
  constructor(@InjectModel(FlightBooking.name) private readonly bookingModel: Model<FlightBookingDocument>) {}

  async listForUser(userId: string, query: FlightBookingListQueryDto): Promise<Paginated<FlightBookingListItemDto>> {
    const sort = parseSort(query.sort, {
      allowedSort: ['firstDepartureAt', 'createdAt', 'status'],
      defaultSort: '-firstDepartureAt',
    });
    const bookings = (await this.bookingModel
      .find(
        { userId: new Types.ObjectId(userId) },
        {
          'segments.flightId': 1,
          'segments.flightNumber': 1,
          'segments.direction': 1,
          'segments.departureAirport': 1,
          'segments.arrivalAirport': 1,
          'segments.departureAt': 1,
          'segments.arrivalAt': 1,
          'segments.cabinClass': 1,
          reference: 1,
          status: 1,
          tripType: 1,
          passengerCounts: 1,
          pricing: 1,
          firstDepartureAt: 1,
          expiresAt: 1,
        },
      )
      .sort(sort)
      .lean<BookingRead[]>()
      .exec()) as BookingRead[];

    const now = new Date();
    const eligible = bookings
      .map((booking) => ({ booking, group: this.resolveGroup(booking, query.group, query.status, now) }))
      .filter((entry): entry is { booking: BookingRead; group: BookingGroup | 'EXPIRED' } => entry.group !== null);
    const page = query.page ?? 1;
    const limit = query.limit ?? DEFAULT_PAGE_SIZE;
    const start = (page - 1) * limit;

    return {
      items: eligible.slice(start, start + limit).map(({ booking, group }) => this.toListItem(booking, group)),
      page,
      limit,
      total: eligible.length,
      totalPages: Math.ceil(eligible.length / limit),
    };
  }

  async getForUser(userId: string, bookingId: string): Promise<FlightBookingDetailDto> {
    const booking = (await this.bookingModel
      .findOne(
        { _id: new Types.ObjectId(bookingId), userId: new Types.ObjectId(userId) },
        { __v: 0, 'passengers.documentNumber': 0 },
      )
      .lean<BookingRead>()
      .exec()) as BookingRead | null;
    if (!booking) {
      throw new NotFoundException({ code: 'FLIGHT_BOOKING_NOT_FOUND', message: 'Flight booking not found' });
    }

    const group = this.resolveGroup(booking, undefined, undefined, new Date()) ?? 'EXPIRED';
    return {
      ...this.toListItem(booking, group),
      passengerCounts: booking.passengerCounts,
      passengers: booking.passengers.map((passenger) => ({
        type: passenger.type,
        fullName: passenger.fullName,
        dateOfBirth: passenger.dateOfBirth,
        extraBags: passenger.extraBags ?? [],
      })),
      expiresAt: booking.expiresAt,
      confirmedAt: booking.confirmedAt,
      completedAt: booking.completedAt,
      pricing: booking.pricing,
    };
  }

  private resolveGroup(
    booking: BookingRead,
    requested: FlightBookingListQueryDto['group'] | undefined,
    requestedStatus: FlightBookingListQueryDto['status'] | undefined,
    now: Date,
  ): BookingGroup | 'EXPIRED' | null {
    if (requestedStatus === BookingStatus.EXPIRED) {
      return booking.status === BookingStatus.EXPIRED ? 'EXPIRED' : null;
    }
    const group = groupFlightBooking(booking, now);
    return requested ? (group === requested ? group : null) : group;
  }

  private toListItem(booking: BookingRead, group: BookingGroup | 'EXPIRED'): FlightBookingListItemDto {
    return {
      id: booking._id.toString(),
      reference: booking.reference,
      group,
      status: booking.status,
      tripType: booking.tripType,
      segments: booking.segments.map((segment) => ({
        direction: segment.direction,
        flightId: segment.flightId.toString(),
        flightNumber: segment.flightNumber,
        departureAirport: segment.departureAirport,
        arrivalAirport: segment.arrivalAirport,
        departureAt: segment.departureAt,
        arrivalAt: segment.arrivalAt,
        cabinClass: segment.cabinClass,
      })),
      passengerCount:
        booking.passengerCounts.adults + booking.passengerCounts.children + booking.passengerCounts.infants,
      currency: booking.pricing.currency,
      total: booking.pricing.total,
      firstDepartureAt: booking.firstDepartureAt,
    };
  }
}
