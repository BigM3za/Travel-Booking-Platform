// Owner: Member 3. FLT-01: request and response DTOs for airlines.
import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, Matches, MaxLength } from 'class-validator';

const trimUpper = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toUpperCase() : value);
const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class CreateAirlineDto {
  @ApiProperty({ example: 'EgyptAir', maxLength: 100 })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name: string;

  @ApiProperty({ example: 'MS', description: '2-3 uppercase letters or digits (A-46). Must be unique.' })
  @Transform(trimUpper)
  @Matches(/^[A-Z0-9]{2,3}$/, { message: 'code must be 2-3 letters or digits, e.g. MS' })
  code: string;
}

/** FLT-01: the moderator edits name and code. */
export class UpdateAirlineDto extends PartialType(CreateAirlineDto) {}

export class AirlineDto {
  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60718' })
  _id: string;

  @ApiProperty({ example: 'EgyptAir' })
  name: string;

  @ApiProperty({ example: 'MS' })
  code: string;

  @ApiPropertyOptional({ description: 'Single logo, or null (FLT-01, GEN-08).', nullable: true })
  logo: { _id: string; url: string; mimeType: string; sizeBytes: number; originalName: string } | null;

  @ApiPropertyOptional({ example: { extraBagPrice: 25, maxExtraBags: 2 } })
  baggagePolicy?: { extraBagPrice: number; maxExtraBags: number };

  @ApiPropertyOptional({ example: { tiers: [{ daysBefore: 7, refundPercent: 50 }] } })
  cancellationPolicy?: { tiers: { daysBefore: number; refundPercent: number }[] };

  @ApiProperty({ example: true, description: 'false = hidden from search (ACC-15).' })
  isActive: boolean;

  @ApiProperty({ example: '2026-11-08T10:00:00.000Z' })
  createdAt: Date;

  @ApiProperty({ example: '2026-11-08T10:00:00.000Z' })
  updatedAt: Date;
}
