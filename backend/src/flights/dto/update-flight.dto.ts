// Owner: Member 3. FLT-05: request DTO for editing a flight. Every field is optional, at least one is required.
import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsOptional, Matches } from 'class-validator';

const trimUpper = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toUpperCase() : value);
const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class UpdateFlightDto {
  @ApiPropertyOptional({ example: 'CAI', description: 'Locked once the flight has an active booking.' })
  @IsOptional()
  @Transform(trimUpper)
  @Matches(/^[A-Z]{3}$/, { message: 'departureAirport must be a 3-letter IATA code, e.g. CAI' })
  departureAirport?: string;

  @ApiPropertyOptional({ example: 'DXB', description: 'Locked once the flight has an active booking.' })
  @IsOptional()
  @Transform(trimUpper)
  @Matches(/^[A-Z]{3}$/, { message: 'arrivalAirport must be a 3-letter IATA code, e.g. DXB' })
  arrivalAirport?: string;

  @ApiPropertyOptional({ example: '2030-06-10T09:30', description: 'New local time at the departure airport.' })
  @IsOptional()
  @Transform(trim)
  @Matches(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, { message: 'departureLocal must look like 2030-06-10T09:30' })
  departureLocal?: string;

  @ApiPropertyOptional({ example: '2030-06-10T14:00', description: 'New local time at the arrival airport.' })
  @IsOptional()
  @Transform(trim)
  @Matches(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, { message: 'arrivalLocal must look like 2030-06-10T14:00' })
  arrivalLocal?: string;
}
