import { ConflictException } from '@nestjs/common';
import { Model } from 'mongoose';
import { BookingStatus } from '../common/enums';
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
});

function makeService(): FlightBookingsService {
  return new FlightBookingsService(
    {} as Model<FlightBookingDocument>,
    {} as never,
    {} as never,
    {} as never,
  );
}

function capture(action: () => void): unknown {
  try {
    action();
  } catch (error) {
    return error;
  }
  throw new Error('Expected action to throw');
}
