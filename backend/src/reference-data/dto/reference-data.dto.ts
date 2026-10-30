// Owner: Member 1. Response and query DTOs for the read-only reference-data endpoints (GEN-12, A-40, A-11).
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, Matches } from 'class-validator';
import { ListQueryDto } from '../../common/dto/list-query.dto';

export class CountryDto {
  @ApiProperty({ example: 'EG', description: 'Original dataset code; also the _id.' })
  _id: string;

  @ApiProperty({ example: 'EG' })
  code: string;

  @ApiProperty({ example: 'Egypt' })
  name: string;

  @ApiProperty({ example: 'EGP' })
  currency: string;
}

export class CityDto {
  @ApiProperty({ example: 'cairo', description: 'Original dataset city_id; also the _id.' })
  _id: string;

  @ApiProperty({ example: 'cairo' })
  cityId: string;

  @ApiProperty({ example: 'Cairo' })
  name: string;

  @ApiProperty({ example: 'EG' })
  countryCode: string;

  @ApiProperty({ example: 'Africa/Cairo', description: 'IANA time zone (A-02).' })
  timezone: string;
}

export class CurrencyDto {
  @ApiProperty({ example: 'EUR' })
  _id: string;

  @ApiProperty({ example: 'EUR' })
  code: string;

  @ApiProperty({ example: ['DE', 'FR'] })
  countryCodes: string[];
}

export class AttractionDto {
  @ApiProperty({ example: 'att-1', description: 'Original dataset attraction_id; also the _id.' })
  _id: string;

  @ApiProperty({ example: 'att-1' })
  attractionId: string;

  @ApiProperty({ example: 'Giza Pyramids and Sphinx' })
  name: string;

  @ApiProperty({ example: 'cairo' })
  cityId: string;
}

export class CitiesQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ example: 'EG', description: 'Only cities of this country (ISO 3166-1 alpha-2).' })
  @IsOptional()
  @Matches(/^[A-Z]{2}$/, { message: 'countryCode must be 2 uppercase letters, e.g. EG' })
  countryCode?: string;
}

export class AttractionsQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ example: 'cairo', description: 'Only attractions in this city.' })
  @IsOptional()
  @Matches(/^[a-z][a-z_]*$/, { message: 'cityId must be a city id such as cairo or new_york' })
  cityId?: string;
}
