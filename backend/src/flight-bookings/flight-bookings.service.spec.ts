import { ConflictException } from '@nestjs/common';
import { Model, Types } from 'mongoose';
import { BookingStatus, TripType } from '../common/enums';
import { FlightBookingsService } from './flight-bookings.service';
import { FlightBooking, FlightBookingDocument } from './schemas/flight-booking.schema';

describe('FlightBookingsService payability guard', () => {
  it('rejects an expired pending hold with HOLD_EXPIRED', () => {
    const error = capture(() =>
      makeService().assertPayable({
        status: BookingStatus.PENDING_PAYMENT,
        expiresAt: new Date(Date.now() - 1),
      }),
    );

    expect(error).toBeInstanceOf(ConflictException);
    expect((error as ConflictException).getResponse()).toMatchObject({ code: 'HOLD_EXPIRED' });
  });

  it('does not reject an unexpired pending hold', () => {
    expect(() =>
      makeService().assertPayable({
        status: BookingStatus.PENDING_PAYMENT,
        expiresAt: new Date(Date.now() + 60_000),
      }),
    ).not.toThrow();
  });

  it('rejects an already expired booking with HOLD_EXPIRED', () => {
    const error = capture(() =>
      makeService().assertPayable({
        status: BookingStatus.EXPIRED,
        expiresAt: new Date(Date.now() - 1),
      }),
    );

    expect(error).toBeInstanceOf(ConflictException);
    expect((error as ConflictException).getResponse()).toMatchObject({ code: 'HOLD_EXPIRED' });
  });

  it.each([BookingStatus.CONFIRMED, BookingStatus.CANCELLED])('rejects a %s booking as not payable', (status) => {
    const error = capture(() =>
      makeService().assertPayable({
        status,
        expiresAt: new Date(Date.now() + 60_000),
      }),
    );

    expect(error).toBeInstanceOf(ConflictException);
    expect((error as ConflictException).getStatus()).toBe(409);
    expect((error as ConflictException).getResponse()).toMatchObject({ code: 'BOOKING_NOT_PAYABLE' });
  });
});

describe('FlightBookingsService completion', () => {
  it('conditionally completes confirmed bookings and sets completedAt', async () => {
    const now = new Date('2026-11-20T12:00:00.000Z');
    const updateMany = jest.fn().mockResolvedValue({ modifiedCount: 1 });
    const service = new FlightBookingsService(
      { updateMany } as unknown as Model<FlightBookingDocument>,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      { notify: jest.fn() } as never,
    );

    await expect(service.completeFinishedBookings(now)).resolves.toBe(1);
    expect(updateMany).toHaveBeenCalledWith(
      { status: BookingStatus.CONFIRMED, lastArrivalAt: { $lte: now } },
      { $set: { status: BookingStatus.COMPLETED, completedAt: now } },
    );
  });
});

describe('FlightBookingsService payment and refund details (PAY-03)', () => {
  it('returns null payment when no attempt exists', async () => {
    const result = await getBookingDetails(null, null);
    expect(result.payment).toBeNull();
    expect(result.refund).toBeNull();
  });

  it('returns a succeeded payment without Stripe credentials', async () => {
    const payment = { _id: new Types.ObjectId(), status: 'SUCCEEDED', amount: 360, currency: 'USD', succeededAt: new Date() };
    const result = await getBookingDetails(payment, null);
    expect(result.payment).toMatchObject({ id: payment._id.toString(), status: 'SUCCEEDED', amount: 360, currency: 'USD' });
    expect(result.payment).not.toHaveProperty('clientSecret');
    expect(result.payment).not.toHaveProperty('stripePaymentIntentId');
  });

  it('returns a failed payment status', async () => {
    const payment = { _id: new Types.ObjectId(), status: 'FAILED', amount: 360, currency: 'USD' };
    const result = await getBookingDetails(payment, null);
    expect(result.payment).toMatchObject({ id: payment._id.toString(), status: 'FAILED', amount: 360, currency: 'USD', succeededAt: null });
  });

  it('returns the latest refund status and failure message', async () => {
    const refund = { _id: new Types.ObjectId(), status: 'FAILED', amount: 180, refundPercent: 50, failureMessage: 'Refund failed.' };
    const result = await getBookingDetails(null, refund);
    expect(result.refund).toMatchObject({ id: refund._id.toString(), status: 'FAILED', amount: 180, refundPercent: 50, failureMessage: 'Refund failed.' });
  });
});

describe('FlightBookingsService zero-refund cancellation notification (GEN-01)', () => {
  it('notifies the user after a confirmed cancellation with a 0% refund', async () => {
    const service = makeService();
    const result = {
      bookingId: '665f1c2a8b7e4f0012345678',
      status: BookingStatus.CANCELLED,
      confirmationRequired: false,
      refundPercent: 0,
      refundAmount: 0,
      currency: 'USD',
      daysBefore: 0,
    };
    (service as unknown as { withTransaction: jest.Mock }).withTransaction = jest.fn().mockResolvedValue(result);
    const notify = jest.fn().mockResolvedValue(undefined);
    Object.defineProperty(service, 'notifications', { value: { notify }, configurable: true });

    await service.cancelForUser('665f1c2a8b7e4f0012345679', result.bookingId, {
      confirm: true,
      expectedRefundAmount: 0,
      expectedRefundPercent: 0,
    });

    expect(notify).toHaveBeenCalledWith(expect.objectContaining({
      userId: '665f1c2a8b7e4f0012345679',
      type: 'BOOKING_CANCELLED',
      link: { resourceType: 'FLIGHT_BOOKING', resourceId: result.bookingId },
    }));
  });
});

describe('FlightBookingsService moderator CSV', () => {
  it.each(['=SUM(A1:A2)', '+formula', '-formula', '@formula', '\tformula', '\rformula'])(
    'protects formula-like CSV cells beginning with %j',
    (value) => {
      const service = makeService();
      const csvCell = (service as unknown as { csvCell: (input: string) => string }).csvCell;
      expect(csvCell(value)).toBe(`"'${value.replace(/"/g, '""')}"`);
    },
  );

  it('escapes quotes, commas and newlines in CSV cells', () => {
    const service = makeService();
    const csvCell = (service as unknown as { csvCell: (input: string) => string }).csvCell;
    expect(csvCell('A "quoted", passenger\nname')).toBe('"A ""quoted"", passenger\nname"');
  });
});

describe('FlightBookingsService local booking times (GEN-06)', () => {
  it('formats local times in different airport zones, including daylight saving time', () => {
    const service = makeService();
    const localTime = (
      service as unknown as {
        localTime: (date: Date, airportCode: string, timezones: Map<string, string>) => string | null;
      }
    ).localTime;
    const timezones = new Map([
      ['CAI', 'Africa/Cairo'],
      ['JFK', 'America/New_York'],
    ]);

    expect(localTime(new Date('2026-07-01T12:00:00.000Z'), 'CAI', timezones)).toBe('2026-07-01T15:00');
    expect(localTime(new Date('2026-07-01T12:00:00.000Z'), 'JFK', timezones)).toBe('2026-07-01T08:00');
    expect(localTime(new Date('2026-01-01T12:00:00.000Z'), 'JFK', timezones)).toBe('2026-01-01T07:00');
    expect(localTime(new Date('2026-07-01T12:00:00.000Z'), 'UNKNOWN', timezones)).toBeNull();
  });
});

function makeService(): FlightBookingsService {
  return new FlightBookingsService(
    {} as Model<FlightBookingDocument>,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    { notify: jest.fn() } as never,
  );
}

async function getBookingDetails(payment: Record<string, unknown> | null, refund: Record<string, unknown> | null) {
  const bookingId = new Types.ObjectId();
  // Dates relative to now: a fixed hold expiry turned this into a stale hold (and getForUser into an expiry
  // transaction the mocks can't run) once that date passed.
  const now = Date.now();
  const departureAt = new Date(now + 30 * 24 * 60 * 60 * 1000);
  const booking = {
    _id: bookingId,
    userId: new Types.ObjectId(),
    status: BookingStatus.PENDING_PAYMENT,
    tripType: TripType.ONE_WAY,
    segments: [{
      flightId: new Types.ObjectId(), cabinId: new Types.ObjectId(), direction: 'OUTBOUND',
      flightNumber: 'SPX101', departureAirport: 'CAI', arrivalAirport: 'DXB',
      departureAt, arrivalAt: new Date(departureAt.getTime() + 210 * 60 * 1000), cabinClass: 'ECONOMY',
    }],
    passengerCounts: { adults: 1, children: 0, infants: 0 }, passengers: [],
    expiresAt: new Date(now + 10 * 60 * 1000), firstDepartureAt: departureAt,
    pricing: { currency: 'USD', total: 360, fareTotal: 360, baggageTotal: 0 },
  };
  const query = <T>(value: T) => {
    const chain = { select: () => chain, sort: () => chain, lean: () => chain, exec: async () => value };
    return chain;
  };
  const service = new FlightBookingsService(
    { findOne: jest.fn(() => query(booking)) } as never,
    { findOne: jest.fn(() => query(payment)) } as never,
    { findOne: jest.fn(() => query(refund)) } as never,
    {} as never, {} as never, {} as never, {} as never, {} as never, {} as never,
  );
  (service as unknown as { getAirportTimezones: jest.Mock }).getAirportTimezones = jest.fn().mockResolvedValue(new Map());
  return service.getForUser(booking.userId.toString(), bookingId.toString());
}

function capture(action: () => void): unknown {
  try {
    action();
  } catch (error) {
    return error;
  }
  throw new Error('Expected action to throw');
}
