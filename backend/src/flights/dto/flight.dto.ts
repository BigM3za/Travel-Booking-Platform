// Owner: Member 3. FLT-03: request and response DTOs for creating a flight.
import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { Matches } from 'class-validator';

const trimUpper = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toUpperCase() : value);
const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class CreateFlightDto {
  @ApiProperty({ example: 'MS777', description: '2-8 letters or digits. Unique per airline and local departure date (A-23).' })
  @Transform(trimUpper)
  @Matches(/^[A-Z0-9]{2,8}$/, { message: 'flightNumber must be 2-8 letters or digits, e.g. MS777' })
  flightNumber: string;

  @ApiProperty({ example: 'CAI', description: 'IATA code from GET /api/airports.' })
  @Transform(trimUpper)
  @Matches(/^[A-Z]{3}$/, { message: 'departureAirport must be a 3-letter IATA code, e.g. CAI' })
  departureAirport: string;

  @ApiProperty({ example: 'DXB', description: 'IATA code from GET /api/airports.' })
  @Transform(trimUpper)
  @Matches(/^[A-Z]{3}$/, { message: 'arrivalAirport must be a 3-letter IATA code, e.g. DXB' })
  arrivalAirport: string;

  @ApiProperty({ example: '2030-06-10T08:00', description: 'Local time at the DEPARTURE airport, YYYY-MM-DDTHH:mm.' })
  @Transform(trim)
  @Matches(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, { message: 'departureLocal must look like 2030-06-10T08:00' })
  departureLocal: string;

  @ApiProperty({ example: '2030-06-10T12:30', description: 'Local time at the ARRIVAL airport, YYYY-MM-DDTHH:mm.' })
  @Transform(trim)
  @Matches(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, { message: 'arrivalLocal must look like 2030-06-10T12:30' })
  arrivalLocal: string;
}

export class FlightDto {
  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60718' })
  _id: string;

  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60700' })
  airlineId: string;

  @ApiProperty({ example: 'MS777' })
  flightNumber: string;

  @ApiProperty({ example: 'CAI' })
  departureAirport: string;

  @ApiProperty({ example: 'DXB' })
  arrivalAirport: string;

  @ApiProperty({ example: '2030-06-10T05:00:00.000Z', description: 'Stored in UTC.' })
  departureAt: Date;

  @ApiProperty({ example: '2030-06-10T08:30:00.000Z', description: 'Stored in UTC.' })
  arrivalAt: Date;

  @ApiProperty({ example: '2030-06-10T08:00', description: 'Local time at the departure airport (GEN-06).' })
  departureLocal: string;

  @ApiProperty({ example: '2030-06-10T12:30', description: 'Local time at the arrival airport (GEN-06).' })
  arrivalLocal: string;

  @ApiProperty({ example: 'Africa/Cairo' })
  departureTimezone: string;

  @ApiProperty({ example: 'Asia/Dubai' })
  arrivalTimezone: string;

  @ApiProperty({ example: 'SCHEDULED', enum: ['SCHEDULED', 'CANCELLED', 'DEPARTED'] })
  status: string;
}
