// Owner: Member 3. FLT-01 (airline list) and FLT-30 (the moderator's own flights): query and response DTOs.
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { ListQueryDto } from '../../common/dto/list-query.dto';
import { CabinClass, FlightStatus } from '../../common/enums';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const toBoolean = ({ value }: { value: unknown }) => (value === 'true' ? true : value === 'false' ? false : value);

export class AirlineListQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ example: 'nile', description: 'Part of the airline name, case-insensitive.' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({
    example: false,
    description: 'Admins only: true = active airlines, false = deactivated ones. Everyone else always sees active airlines only.',
  })
  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  isActive?: boolean;
}

export class AirlineListItemDto {
  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60700' })
  _id: string;

  @ApiProperty({ example: 'EgyptAir' })
  name: string;

  @ApiProperty({ example: 'MS' })
  code: string;

  @ApiProperty({ nullable: true, description: 'Single logo or null (GEN-08).' })
  logo: { _id: string; url: string; mimeType: string; sizeBytes: number; originalName: string } | null;

  @ApiProperty({ example: true })
  isActive: boolean;

  @ApiProperty({ example: '2026-11-08T10:00:00.000Z' })
  createdAt: Date;
}

export class AirlineFlightsQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ enum: FlightStatus, description: 'Only flights with this status.' })
  @IsOptional()
  @IsEnum(FlightStatus)
  status?: FlightStatus;

  @ApiPropertyOptional({ example: 'MS7', description: 'Part of the flight number, case-insensitive.' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(8)
  search?: string;
}

export class AirlineFlightCabinDto {
  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60799' })
  _id: string;

  @ApiProperty({ enum: CabinClass, example: CabinClass.ECONOMY })
  cabinClass: CabinClass;

  @ApiProperty({ example: 180 })
  seatsTotal: number;

  @ApiProperty({ example: 150 })
  seatsAvailable: number;

  @ApiProperty({ example: 10 })
  seatsHeld: number;

  @ApiProperty({ example: 20 })
  seatsBooked: number;

  @ApiProperty({ example: 250 })
  price: number;
}

export class AirlineFlightItemDto {
  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60718' })
  _id: string;

  @ApiProperty({ example: 'MS777' })
  flightNumber: string;

  @ApiProperty({ enum: FlightStatus, example: FlightStatus.SCHEDULED })
  status: FlightStatus;

  @ApiProperty({ example: 'CAI' })
  departureAirport: string;

  @ApiProperty({ example: 'DXB' })
  arrivalAirport: string;

  @ApiProperty({ example: '2030-06-10T05:00:00.000Z', description: 'UTC.' })
  departureAt: Date;

  @ApiProperty({ example: '2030-06-10T09:00:00.000Z', description: 'UTC.' })
  arrivalAt: Date;

  @ApiProperty({ example: '2030-06-10T08:00', description: 'Local time at the departure airport (GEN-06).' })
  departureLocal: string;

  @ApiProperty({ example: '2030-06-10T13:00', description: 'Local time at the arrival airport (GEN-06).' })
  arrivalLocal: string;

  @ApiProperty({ example: 'Africa/Cairo' })
  departureTimezone: string;

  @ApiProperty({ example: 'Asia/Dubai' })
  arrivalTimezone: string;

  @ApiProperty({ type: [AirlineFlightCabinDto], description: 'Seat counters are visible to the moderator.' })
  cabins: AirlineFlightCabinDto[];
}