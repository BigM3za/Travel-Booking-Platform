import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { BookingStatus, CabinClass, PassengerType, TripType } from '../../common/enums';
import {
  CompleteFlightBookingDto,
  BookingIdParamDto,
  FlightBookingListQueryDto,
  HoldFlightBookingDto,
} from './flight-booking.dto';

async function validationErrors(value: object) {
  const errors = await validate(value);
  return errors;
}

describe('flight booking DTO validation', () => {
  it('accepts a valid one-way hold request and transforms numeric counts (FLT-22)', async () => {
    const dto = plainToInstance(HoldFlightBookingDto, {
      tripType: TripType.ONE_WAY,
      segments: [{ flightId: '665f1c2a8b7e4f0012345678', cabinId: '665f1c2a8b7e4f0012345679', cabinClass: CabinClass.ECONOMY }],
      passengerCounts: { adults: '1', children: '1', infants: '0' },
    });

    expect(await validationErrors(dto)).toEqual([]);
    expect(dto.passengerCounts.adults).toBe(1);
    expect(dto.passengerCounts.children).toBe(1);
  });

  it('rejects invalid hold IDs, trip type and missing segments (FLT-22)', async () => {
    const dto = plainToInstance(HoldFlightBookingDto, {
      tripType: 'INVALID',
      segments: [{ flightId: 'not-an-id', cabinId: 'not-an-id' }],
      passengerCounts: { adults: 0 },
    });

    const errors = await validationErrors(dto);
    expect(errors.map((error) => error.property)).toEqual(expect.arrayContaining(['tripType', 'segments', 'passengerCounts']));
    expect(errors.find((error) => error.property === 'segments')?.children?.map((error) => error.property)).toEqual(
      expect.arrayContaining(['0']),
    );
    expect(errors.find((error) => error.property === 'segments')?.children?.[0].children?.map((error) => error.property)).toEqual(
      expect.arrayContaining(['flightId', 'cabinId']),
    );
  });

  it('accepts passenger details with optional baggage (FLT-19)', async () => {
    const dto = plainToInstance(CompleteFlightBookingDto, {
      bookingId: '665f1c2a8b7e4f0012345678',
      passengers: [
        {
          type: PassengerType.ADULT,
          fullName: 'Test Passenger',
          dateOfBirth: '1998-04-15',
          documentNumber: 'P1234567',
          extraBags: [{ weightKg: '12.5' }],
        },
      ],
    });

    expect(await validationErrors(dto)).toEqual([]);
    expect(dto.passengers[0].extraBags?.[0].weightKg).toBe(12.5);
  });

  it('rejects invalid passenger dates, types and baggage weights (FLT-19)', async () => {
    const dto = plainToInstance(CompleteFlightBookingDto, {
      passengers: [
        {
          type: 'INVALID',
          fullName: '',
          dateOfBirth: 'not-a-date',
          documentNumber: 'x',
          extraBags: [{ weightKg: 0 }],
        },
      ],
    });

    const errors = await validationErrors(dto);
    const passengerErrors = errors.find((error) => error.property === 'passengers')?.children?.[0];
    expect(passengerErrors?.children?.map((error) => error.property)).toEqual(
      expect.arrayContaining(['type', 'dateOfBirth', 'extraBags']),
    );
    expect(passengerErrors?.children?.find((error) => error.property === 'extraBags')?.children?.[0].children?.map((error) => error.property)).toEqual(
      expect.arrayContaining(['weightKg']),
    );
  });

  it('transforms and validates pagination/group filters (GEN-05, A-36)', async () => {
    const dto = plainToInstance(FlightBookingListQueryDto, {
      page: '2',
      limit: '10',
      group: 'UPCOMING',
      status: BookingStatus.EXPIRED,
    });
    expect(await validationErrors(dto)).toEqual([]);
    expect(dto.page).toBe(2);
    expect(dto.limit).toBe(10);
    expect(dto.status).toBe(BookingStatus.EXPIRED);

    const invalid = plainToInstance(FlightBookingListQueryDto, { group: 'EXPIRED' });
    expect((await validationErrors(invalid)).map((error) => error.property)).toContain('group');
  });

  it('rejects a malformed moderator flight id before service execution (FLT-29)', async () => {
    const dto = plainToInstance(BookingIdParamDto, { id: 'not-a-mongo-id' });
    expect((await validationErrors(dto)).map((error) => error.property)).toContain('id');
  });
});
