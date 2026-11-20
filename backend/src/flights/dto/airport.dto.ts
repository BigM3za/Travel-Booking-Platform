// Owner: Member 3. FLT-02: response and query DTOs for the airport list.
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, Matches } from 'class-validator';
import { ListQueryDto } from '../../common/dto/list-query.dto';

export class AirportDto {
  @ApiProperty({ example: 'CAI', description: 'IATA code; also the _id.' })
  _id: string;

  @ApiProperty({ example: 'CAI' })
  iataCode: string;

  @ApiProperty({ example: 'Cairo International Airport' })
  name: string;

  @ApiProperty({ example: 'cairo' })
  cityId: string;

  @ApiProperty({ example: 'EG' })
  countryCode: string;

  @ApiProperty({ example: 'Africa/Cairo', description: 'IANA time zone; flight times are shown in it (GEN-06).' })
  timezone: string;
}

export class AirportsQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ example: 'cairo', description: 'Only airports of this city (used by ITN-26).' })
  @IsOptional()
  @Matches(/^[a-z][a-z_]*$/, { message: 'cityId must be a city id such as cairo or new_york' })
  cityId?: string;

  @ApiPropertyOptional({ example: 'EG', description: 'Only airports of this country (ISO 3166-1 alpha-2).' })
  @IsOptional()
  @Matches(/^[A-Z]{2}$/, { message: 'countryCode must be 2 uppercase letters, e.g. EG' })
  countryCode?: string;
}
