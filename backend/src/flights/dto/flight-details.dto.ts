// Owner: Member 3. FLT-17, FLT-30, GEN-06: response DTOs for the flight details endpoint.
import { ApiProperty } from '@nestjs/swagger';
import { CabinClass } from '../../common/enums';

export class AirportSummaryDto {
  @ApiProperty({ example: 'CAI' })
  code: string;

  @ApiProperty({ example: 'Cairo International Airport' })
  name: string;

  @ApiProperty({ example: 'cairo' })
  cityId: string;

  @ApiProperty({ example: 'EG' })
  countryCode: string;

  @ApiProperty({ example: 'Africa/Cairo' })
  timezone: string;
}

export class FlightEndpointDto {
  @ApiProperty({ type: AirportSummaryDto })
  airport: AirportSummaryDto;

  @ApiProperty({ example: '2030-06-10T05:00:00.000Z', description: 'UTC instant.' })
  at: Date;

  @ApiProperty({ example: '2030-06-10T08:00', description: 'Local time at this airport (GEN-06).' })
  local: string;
}

export class FlightAirlineDto {
  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60700' })
  _id: string;

  @ApiProperty({ example: 'EgyptAir' })
  name: string;

  @ApiProperty({ example: 'MS' })
  code: string;

  @ApiProperty({ example: '/uploads/3f1c0a52.png', nullable: true })
  logoUrl: string | null;

  @ApiProperty({ example: true })
  isActive: boolean;
}

export class CabinDetailsDto {
  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60799' })
  _id: string;

  @ApiProperty({ enum: CabinClass, example: CabinClass.ECONOMY })
  cabinClass: CabinClass;

  @ApiProperty({ example: 250, description: 'EGP fare per adult or child.' })
  price: number;

  @ApiProperty({ example: 3, description: 'Seats that can still be booked (total - booked - held).' })
  seatsRemaining: number;

  @ApiProperty({ example: 180 })
  seatsTotal: number;

  @ApiProperty({ example: { freeBags: 1, maxBagKg: 23 }, description: 'Free baggage allowance per passenger.' })
  baggage: { freeBags: number; maxBagKg: number };
}

export class FlightDetailsDto {
  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60718' })
  _id: string;

  @ApiProperty({ example: 'MS777' })
  flightNumber: string;

  @ApiProperty({ example: 'SCHEDULED', enum: ['SCHEDULED', 'CANCELLED', 'DEPARTED'] })
  status: string;

  @ApiProperty({ example: true, description: 'Scheduled, airline active and departure in the future.' })
  bookable: boolean;

  @ApiProperty({ type: FlightAirlineDto })
  airline: FlightAirlineDto;

  @ApiProperty({ type: FlightEndpointDto })
  departure: FlightEndpointDto;

  @ApiProperty({ type: FlightEndpointDto })
  arrival: FlightEndpointDto;

  @ApiProperty({ example: 240, description: 'Flight duration in minutes (UTC difference).' })
  durationMinutes: number;

  @ApiProperty({ type: [CabinDetailsDto] })
  cabins: CabinDetailsDto[];

  @ApiProperty({
    example: { extraBagPrice: 25, maxExtraBags: 2 },
    nullable: true,
    description: 'Extra bag price (EGP) and maximum extra bags per passenger; null if the airline set none (FLT-08).',
  })
  extraBagPolicy: { extraBagPrice: number; maxExtraBags: number } | null;

  @ApiProperty({
    example: { tiers: [{ daysBefore: 7, refundPercent: 50 }] },
    description: 'Refund tiers by days before departure, highest threshold first (FLT-09). No tiers = 0% refund.',
  })
  cancellationPolicy: { tiers: { daysBefore: number; refundPercent: number }[] };
}