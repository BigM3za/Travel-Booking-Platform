import { BadRequestException, ConflictException } from '@nestjs/common';
import { BookingStatus, CancelledBy, PassengerType } from '../common/enums';
import {
  ageOnLocalDate,
  assertBookingTransition,
  calculateFlightPricing,
  calculateRefund,
  expectedPassengerType,
  groupFlightBooking,
  validatePassengerDetails,
  validatePassengerCounts,
  validatePassengerRules,
  validateRoundTripSegments,
} from './rules';

describe('flight booking rules', () => {
  const outboundDate = '2026-12-01';
  const adultDob = new Date('1998-04-15T00:00:00Z');
  const childDob = new Date('2016-04-15T00:00:00Z');
  const infantDob = new Date('2025-04-15T00:00:00Z');

  it('calculates age on the outbound local date (A-21)', () => {
    expect(ageOnLocalDate(new Date('2014-12-02T00:00:00Z'), outboundDate)).toBe(11);
    expect(ageOnLocalDate(new Date('2014-12-01T00:00:00Z'), outboundDate)).toBe(12);
  });

  it('maps passenger ages to adult, child and infant', () => {
    expect(expectedPassengerType(adultDob, outboundDate)).toBe(PassengerType.ADULT);
    expect(expectedPassengerType(childDob, outboundDate)).toBe(PassengerType.CHILD);
    expect(expectedPassengerType(infantDob, outboundDate)).toBe(PassengerType.INFANT);
  });

  it('enforces passenger counts and infant limits (FLT-12)', () => {
    expect(() =>
      validatePassengerRules(
        [{ type: PassengerType.ADULT, dateOfBirth: adultDob }],
        { adults: 1, children: 0, infants: 0 },
        outboundDate,
      ),
    ).not.toThrow();

    expect(() => validatePassengerRules([], { adults: 0, children: 0, infants: 0 }, outboundDate)).toThrow(
      BadRequestException,
    );
    expect(() => validatePassengerRules([], { adults: 1, children: 0, infants: 2 }, outboundDate)).toThrow(
      BadRequestException,
    );
  });

  it('validates passenger counts directly (FLT-12)', () => {
    expect(() => validatePassengerCounts({ adults: 0, children: 0, infants: 0 })).toThrow(BadRequestException);
    expect(() => validatePassengerCounts({ adults: 1, children: 0, infants: 2 })).toThrow(BadRequestException);
    expect(() => validatePassengerCounts({ adults: 1, children: -1, infants: 0 })).toThrow(BadRequestException);
    expect(() => validatePassengerCounts({ adults: 1.5, children: 0, infants: 0 })).toThrow(BadRequestException);
    expect(() => validatePassengerCounts({ adults: 2, children: 1, infants: 2 })).not.toThrow();
  });

  it.each([
    ['RETURN_BEFORE_OUTBOUND', { departureAt: new Date('2026-12-01T10:00:00Z') }],
    ['RETURN_NOT_REVERSE_ROUTE', { departureAirport: 'JFK' }],
    ['RETURN_SAME_FLIGHT', { flightId: 'outbound' }],
  ])('rejects invalid round-trip segments with %s', (code, returningOverrides) => {
    const outbound = {
      flightId: 'outbound',
      departureAirport: 'CAI',
      arrivalAirport: 'LHR',
      departureAt: new Date('2026-12-01T08:00:00Z'),
      arrivalAt: new Date('2026-12-01T12:00:00Z'),
    };
    const returning = {
      flightId: 'returning',
      departureAirport: 'LHR',
      arrivalAirport: 'CAI',
      departureAt: new Date('2026-12-01T14:00:00Z'),
      arrivalAt: new Date('2026-12-01T18:00:00Z'),
      ...returningOverrides,
    };

    expect(() => validateRoundTripSegments(outbound, returning)).toThrow(
      expect.objectContaining({ response: expect.objectContaining({ code }) }),
    );
  });

  it('rejects a passenger type that does not match the date of birth (A-21)', () => {
    expect(() =>
      validatePassengerDetails(
        [
          {
            type: PassengerType.ADULT,
            dateOfBirth: new Date('2020-01-01T00:00:00.000Z'),
            extraBags: [{ weightKg: 20 }],
          },
        ],
        { adults: 1, children: 0, infants: 0 },
        '2026-12-01',
        [23],
        2,
        new Date('2026-11-11T00:00:00.000Z'),
      ),
    ).toThrow(expect.objectContaining({ response: expect.objectContaining({ code: 'PASSENGER_TYPE_MISMATCH' }) }));
  });

  it('rejects passenger details when the count differs from the hold (FLT-19)', () => {
    expect(() =>
      validatePassengerDetails(
        [{ type: PassengerType.ADULT, dateOfBirth: new Date('1998-04-15T00:00:00.000Z'), extraBags: [] }],
        { adults: 2, children: 0, infants: 0 },
        '2026-12-01',
        [23],
        2,
        new Date('2026-11-11T00:00:00.000Z'),
      ),
    ).toThrow(expect.objectContaining({ response: expect.objectContaining({ code: 'PASSENGER_COUNT_MISMATCH' }) }));
  });

  it('rejects a bag heavier than a cabin limit (FLT-19)', () => {
    expect(() =>
      validatePassengerDetails(
        [
          {
            type: PassengerType.ADULT,
            dateOfBirth: new Date('1998-04-15T00:00:00.000Z'),
            extraBags: [{ weightKg: 24 }],
          },
        ],
        { adults: 1, children: 0, infants: 0 },
        '2026-12-01',
        [23],
        2,
        new Date('2026-11-11T00:00:00.000Z'),
      ),
    ).toThrow(expect.objectContaining({ response: expect.objectContaining({ code: 'BAG_WEIGHT_EXCEEDED' }) }));
  });

  it('rejects more bags than the airline allows (FLT-19, A-409)', () => {
    expect(() =>
      validatePassengerDetails(
        [
          {
            type: PassengerType.ADULT,
            dateOfBirth: new Date('1998-04-15T00:00:00.000Z'),
            extraBags: [{ weightKg: 20 }, { weightKg: 20 }, { weightKg: 20 }],
          },
        ],
        { adults: 1, children: 0, infants: 0 },
        '2026-12-01',
        [23],
        2,
        new Date('2026-11-11T00:00:00.000Z'),
      ),
    ).toThrow(expect.objectContaining({ response: expect.objectContaining({ code: 'TOO_MANY_BAGS' }) }));
  });

  it('rejects a future date of birth using the UTC calendar date (A-410)', () => {
    expect(() =>
      validatePassengerDetails(
        [{ type: PassengerType.ADULT, dateOfBirth: new Date('2026-11-12T00:00:00.000Z'), extraBags: [] }],
        { adults: 1, children: 0, infants: 0 },
        '2026-12-01',
        [23],
        2,
        new Date('2026-11-11T12:00:00.000Z'),
      ),
    ).toThrow(expect.objectContaining({ response: expect.objectContaining({ code: 'DOB_IN_FUTURE' }) }));
  });

  it('accepts a date of birth equal to today in UTC (A-410)', () => {
    expect(() =>
      validatePassengerDetails(
        [
          { type: PassengerType.ADULT, dateOfBirth: new Date('1998-04-15T00:00:00.000Z'), extraBags: [] },
          { type: PassengerType.INFANT, dateOfBirth: new Date('2026-11-11T00:00:00.000Z'), extraBags: [] },
        ],
        { adults: 1, children: 0, infants: 1 },
        '2026-11-12',
        [23],
        2,
        new Date('2026-11-11T12:00:00.000Z'),
      ),
    ).not.toThrow();
  });

  it('rejects a passenger whose declared type does not match DOB (A-21)', () => {
    expect(() =>
      validatePassengerRules(
        [
          { type: PassengerType.ADULT, dateOfBirth: adultDob },
          { type: PassengerType.CHILD, dateOfBirth: adultDob },
        ],
        { adults: 1, children: 1, infants: 0 },
        outboundDate,
      ),
    ).toThrow(BadRequestException);
  });

  it('calculates one-way and round-trip fares, infant fare and baggage (FLT-19, A-42)', () => {
    expect(
      calculateFlightPricing(
        [{ unitFare: 200 }, { unitFare: 250 }],
        [
          { type: PassengerType.ADULT, extraBags: 1 },
          { type: PassengerType.CHILD, extraBags: 0 },
          { type: PassengerType.INFANT, extraBags: 0 },
        ],
        30,
      ),
    ).toEqual({ fareTotal: 945, baggageTotal: 30, total: 975, currency: 'USD' });
  });

  it('rounds each infant fare per segment (A-42)', () => {
    expect(
      calculateFlightPricing(
        [{ unitFare: 33.33 }],
        [
          { type: PassengerType.ADULT, extraBags: 0 },
          { type: PassengerType.ADULT, extraBags: 0 },
          { type: PassengerType.INFANT, extraBags: 0 },
          { type: PassengerType.INFANT, extraBags: 0 },
        ],
        0,
      ),
    ).toEqual({ fareTotal: 73.32, baggageTotal: 0, total: 73.32, currency: 'USD' });
  });

  it('groups bookings according to A-36', () => {
    const now = new Date('2026-11-01T00:00:00Z');
    const dates = {
      future: new Date('2026-12-01T00:00:00Z'),
      past: new Date('2026-10-01T00:00:00Z'),
      expires: new Date('2026-11-01T00:10:00Z'),
    };

    expect(
      groupFlightBooking(
        { status: BookingStatus.PENDING_PAYMENT, firstDepartureAt: dates.future, expiresAt: dates.expires },
        now,
      ),
    ).toBe('UPCOMING');
    expect(
      groupFlightBooking(
        { status: BookingStatus.CONFIRMED, firstDepartureAt: dates.future, expiresAt: dates.expires },
        now,
      ),
    ).toBe('UPCOMING');
    expect(
      groupFlightBooking(
        { status: BookingStatus.CONFIRMED, firstDepartureAt: dates.past, expiresAt: dates.expires },
        now,
      ),
    ).toBe('PAST');
    expect(
      groupFlightBooking(
        { status: BookingStatus.COMPLETED, firstDepartureAt: dates.past, expiresAt: dates.expires },
        now,
      ),
    ).toBe('PAST');
    expect(
      groupFlightBooking(
        { status: BookingStatus.CANCELLED, firstDepartureAt: dates.future, expiresAt: dates.expires },
        now,
      ),
    ).toBe('CANCELLED');
    expect(
      groupFlightBooking(
        { status: BookingStatus.EXPIRED, firstDepartureAt: dates.future, expiresAt: dates.expires },
        now,
      ),
    ).toBeNull();
  });

  it('selects the highest applicable refund tier and rounds money (FLT-26, A-22, A-42)', () => {
    const result = calculateRefund(
      199.99,
      [
        { daysBefore: 0, refundPercent: 0 },
        { daysBefore: 7, refundPercent: 50 },
        { daysBefore: 30, refundPercent: 80 },
      ],
      new Date('2026-12-31T00:00:00Z'),
      new Date('2026-12-01T12:00:00Z'),
      CancelledBy.USER,
    );
    expect(result).toEqual({ daysBefore: 29, refundPercent: 50, refundAmount: 100 });
    expect(
      calculateRefund(
        199.99,
        [],
        new Date('2026-12-01T00:00:00Z'),
        new Date('2026-12-02T00:00:00Z'),
        CancelledBy.PROVIDER,
      ),
    ).toEqual({ refundPercent: 100, refundAmount: 199.99 });
  });

  it('enforces only GEN-11 transitions', () => {
    expect(() => assertBookingTransition(BookingStatus.PENDING_PAYMENT, BookingStatus.EXPIRED)).not.toThrow();
    expect(() => assertBookingTransition(BookingStatus.CONFIRMED, BookingStatus.CANCELLED)).not.toThrow();
    expect(() => assertBookingTransition(BookingStatus.CONFIRMED, BookingStatus.COMPLETED)).not.toThrow();
    expect(() => assertBookingTransition(BookingStatus.PENDING_PAYMENT, BookingStatus.CANCELLED)).toThrow(
      ConflictException,
    );
    expect(() => assertBookingTransition(BookingStatus.EXPIRED, BookingStatus.CONFIRMED)).toThrow(ConflictException);
  });
});
