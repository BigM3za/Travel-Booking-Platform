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

  it.each([BookingStatus.CONFIRMED, BookingStatus.CANCELLED])(
    'rejects a %s booking as not payable',
    (status) => {
      const error = capture(() =>
        makeService().assertPayable({
          status,
          expiresAt: new Date(Date.now() + 60_000),
        }),
      );

      expect(error).toBeInstanceOf(ConflictException);
      expect((error as ConflictException).getStatus()).toBe(409);
      expect((error as ConflictException).getResponse()).toMatchObject({ code: 'BOOKING_NOT_PAYABLE' });
    },
  );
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
    );

    await expect(service.completeFinishedBookings(now)).resolves.toBe(1);
    expect(updateMany).toHaveBeenCalledWith(
      { status: BookingStatus.CONFIRMED, lastArrivalAt: { $lte: now } },
      { $set: { status: BookingStatus.COMPLETED, completedAt: now } },
    );
  });
});

function makeService(): FlightBookingsService {
  return new FlightBookingsService({} as Model<FlightBookingDocument>, {} as never, {} as never, {} as never);
}

function capture(action: () => void): unknown {
  try {
    action();
  } catch (error) {
    return error;
  }
  throw new Error('Expected action to throw');
}
