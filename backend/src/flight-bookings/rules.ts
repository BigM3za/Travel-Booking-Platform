import { BadRequestException, ConflictException } from '@nestjs/common';
import { DateTime } from 'luxon';
import { PLATFORM_CURRENCY } from '../common/constants';
import { roundMoney } from '../common/money';
import { BookingStatus, CancelledBy, PassengerType } from '../common/enums';
import { CancellationTier } from '../common/schemas';
import { canTransition } from '../common/enums/booking.enum';

export interface PassengerRuleInput {
  type: PassengerType;
  dateOfBirth: Date;
}

export interface PassengerRuleCounts {
  adults: number;
  children: number;
  infants: number;
}

export interface PassengerDetailsRuleInput extends PassengerRuleInput {
  extraBags: Array<{ weightKg: number }>;
}

export interface PricingSegment {
  unitFare: number;
}

export interface PricingPassenger {
  type: PassengerType;
  extraBags: number;
}

export interface FlightPricingResult {
  fareTotal: number;
  baggageTotal: number;
  total: number;
  currency: typeof PLATFORM_CURRENCY;
}

export interface RefundResult {
  refundPercent: number;
  refundAmount: number;
  daysBefore?: number;
}

export type BookingGroup = 'UPCOMING' | 'PAST' | 'CANCELLED';

export interface RoundTripSegmentRuleInput {
  flightId: string;
  departureAirport: string;
  arrivalAirport: string;
  departureAt: Date;
  arrivalAt: Date;
}

export function validateRoundTripSegments(
  outbound: RoundTripSegmentRuleInput,
  returning: RoundTripSegmentRuleInput,
): void {
  if (outbound.flightId === returning.flightId) {
    throw new BadRequestException({
      code: 'RETURN_SAME_FLIGHT',
      message: 'A round trip must use different outbound and return flights',
    });
  }
  if (returning.departureAt < outbound.arrivalAt) {
    throw new BadRequestException({
      code: 'RETURN_BEFORE_OUTBOUND',
      message: 'The return flight must depart after the outbound flight arrives',
    });
  }
  if (
    outbound.departureAirport !== returning.arrivalAirport ||
    outbound.arrivalAirport !== returning.departureAirport
  ) {
    throw new BadRequestException({
      code: 'RETURN_NOT_REVERSE_ROUTE',
      message: 'The return flight route must reverse the outbound route',
    });
  }
}

export function validatePassengerCounts(counts: PassengerRuleCounts): void {
  if (!Number.isInteger(counts.adults) || counts.adults < 1) {
    throw new BadRequestException('At least one adult is required (FLT-12).');
  }
  if (!Number.isInteger(counts.children) || counts.children < 0) {
    throw new BadRequestException('Children count must be a non-negative integer (FLT-12).');
  }
  if (!Number.isInteger(counts.infants) || counts.infants < 0) {
    throw new BadRequestException('Infants count must be a non-negative integer (FLT-12).');
  }
  if (counts.infants > counts.adults) {
    throw new BadRequestException('Infants cannot exceed adults (FLT-12).');
  }
}

export function ageOnLocalDate(dateOfBirth: Date, localDate: string): number {
  const birth = DateTime.fromJSDate(dateOfBirth, { zone: 'utc' });
  const date = DateTime.fromISO(localDate, { zone: 'utc' });
  if (!birth.isValid || !date.isValid) throw new BadRequestException('Invalid passenger or departure date');

  let age = date.year - birth.year;
  if (date.month < birth.month || (date.month === birth.month && date.day < birth.day)) age -= 1;
  return age;
}

export function expectedPassengerType(dateOfBirth: Date, outboundLocalDate: string): PassengerType {
  const age = ageOnLocalDate(dateOfBirth, outboundLocalDate);
  if (age < 2) return PassengerType.INFANT;
  if (age < 12) return PassengerType.CHILD;
  return PassengerType.ADULT;
}

export function validatePassengerRules(
  passengers: PassengerRuleInput[],
  counts: PassengerRuleCounts,
  outboundLocalDate: string,
): void {
  validatePassengerCounts(counts);

  const expectedTotal = counts.adults + counts.children + counts.infants;
  if (passengers.length !== expectedTotal) {
    throw new BadRequestException('Passenger count does not match passengerCounts (FLT-12).');
  }

  const actual = {
    [PassengerType.ADULT]: 0,
    [PassengerType.CHILD]: 0,
    [PassengerType.INFANT]: 0,
  };
  for (const passenger of passengers) {
    const expected = expectedPassengerType(passenger.dateOfBirth, outboundLocalDate);
    if (passenger.type !== expected) {
      throw new BadRequestException(`Passenger type must be ${expected} for the supplied date of birth (A-21).`);
    }
    actual[passenger.type] += 1;
  }

  if (
    actual[PassengerType.ADULT] !== counts.adults ||
    actual[PassengerType.CHILD] !== counts.children ||
    actual[PassengerType.INFANT] !== counts.infants
  ) {
    throw new BadRequestException('Passenger types do not match passengerCounts (FLT-12).');
  }
}

export function validatePassengerDetails(
  passengers: PassengerDetailsRuleInput[],
  counts: PassengerRuleCounts,
  outboundLocalDate: string,
  cabinMaxBagKg: number[],
  maxExtraBags: number,
  now = new Date(),
): void {
  validatePassengerCounts(counts);

  const expectedTotal = counts.adults + counts.children + counts.infants;
  if (passengers.length !== expectedTotal) {
    throw new BadRequestException({
      code: 'PASSENGER_COUNT_MISMATCH',
      message: 'Passenger count does not match the hold',
    });
  }

  const todayUtc = DateTime.fromJSDate(now, { zone: 'utc' }).toISODate();
  for (const passenger of passengers) {
    const dateOfBirth = DateTime.fromJSDate(passenger.dateOfBirth, { zone: 'utc' });
    if (!dateOfBirth.isValid || dateOfBirth.toISODate()! > todayUtc!) {
      throw new BadRequestException({
        code: 'DOB_IN_FUTURE',
        message: 'Date of birth cannot be in the future',
      });
    }

    const expected = expectedPassengerType(passenger.dateOfBirth, outboundLocalDate);
    if (passenger.type !== expected) {
      throw new BadRequestException({
        code: 'PASSENGER_TYPE_MISMATCH',
        message: `Passenger type must be ${expected} for the supplied date of birth`,
      });
    }

    if (passenger.extraBags.length > maxExtraBags) {
      throw new BadRequestException({
        code: 'TOO_MANY_BAGS',
        message: 'Passenger has more extra bags than the airline allows',
      });
    }

    for (const bag of passenger.extraBags) {
      if (cabinMaxBagKg.some((maxBagKg) => bag.weightKg > maxBagKg)) {
        throw new BadRequestException({
          code: 'BAG_WEIGHT_EXCEEDED',
          message: 'Extra bag exceeds a cabin weight limit',
        });
      }
    }
  }
}

export function calculateFlightPricing(
  segments: PricingSegment[],
  passengers: PricingPassenger[],
  extraBagPrice: number,
): FlightPricingResult {
  if (segments.length === 0) throw new BadRequestException('At least one flight segment is required.');
  if (extraBagPrice < 0) throw new BadRequestException('Extra bag price cannot be negative.');

  const fareTotal = roundMoney(
    segments.reduce(
      (total, segment) =>
        total +
        passengers.reduce(
          (segmentTotal, passenger) =>
            segmentTotal +
            (passenger.type === PassengerType.INFANT ? roundMoney(segment.unitFare * 0.1) : segment.unitFare),
          0,
        ),
      0,
    ),
  );
  const baggageTotal = roundMoney(
    passengers.reduce((total, passenger) => total + passenger.extraBags * extraBagPrice, 0),
  );
  return { fareTotal, baggageTotal, total: roundMoney(fareTotal + baggageTotal), currency: PLATFORM_CURRENCY };
}

export function groupFlightBooking(
  booking: { status: BookingStatus; firstDepartureAt: Date; expiresAt: Date },
  now = new Date(),
): BookingGroup | null {
  if (booking.status === BookingStatus.CANCELLED) return 'CANCELLED';
  if (booking.status === BookingStatus.PENDING_PAYMENT && booking.expiresAt.getTime() > now.getTime())
    return 'UPCOMING';
  if (booking.status === BookingStatus.CONFIRMED && booking.firstDepartureAt.getTime() > now.getTime())
    return 'UPCOMING';
  if (booking.status === BookingStatus.COMPLETED || booking.status === BookingStatus.CONFIRMED) return 'PAST';
  return null;
}

export function calculateRefund(
  total: number,
  tiers: CancellationTier[],
  departureAt: Date,
  now: Date,
  cancelledBy: CancelledBy,
): RefundResult {
  if (total < 0) throw new BadRequestException('Booking total cannot be negative.');
  if (cancelledBy === CancelledBy.PROVIDER) return { refundPercent: 100, refundAmount: roundMoney(total) };

  const daysBefore = Math.max(0, Math.floor((departureAt.getTime() - now.getTime()) / 86_400_000));
  const applicable = tiers
    .filter((tier) => tier.daysBefore <= daysBefore)
    .sort((left, right) => right.daysBefore - left.daysBefore)[0];
  const refundPercent = applicable?.refundPercent ?? 0;
  return { daysBefore, refundPercent, refundAmount: roundMoney(total * (refundPercent / 100)) };
}

export function assertBookingTransition(from: BookingStatus, to: BookingStatus): void {
  if (!canTransition(from, to)) {
    throw new ConflictException(`Illegal booking transition: ${from} -> ${to} (GEN-11).`);
  }
}
