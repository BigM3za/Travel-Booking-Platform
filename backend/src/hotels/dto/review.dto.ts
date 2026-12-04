// Owner: Member 5. HTL-23 reviews of completed stays, HTL-24 a hotel's reviews and rating.
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { ListQueryDto } from '../../common/dto/list-query.dto';
import { LIMITS } from '../../common/constants';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class CreateReviewDto {
  @ApiProperty({ example: 5, minimum: 1, maximum: 5, description: 'Whole number 1-5.' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(5)
  rating: number;

  @ApiPropertyOptional({ example: 'Lovely staff and a great view of the Nile.', maxLength: LIMITS.reviewTextMax })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(LIMITS.reviewTextMax)
  text?: string;
}

/** HTL-23: change the rating and/or the text. An empty text removes it. */
export class UpdateReviewDto {
  @ApiPropertyOptional({ example: 4, minimum: 1, maximum: 5 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(5)
  rating?: number;

  @ApiPropertyOptional({ example: 'Updated: breakfast was great too.', maxLength: LIMITS.reviewTextMax })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(LIMITS.reviewTextMax)
  text?: string;
}

/** HTL-24: page and limit; reviews are always newest first. */
export class ReviewListQueryDto extends ListQueryDto {}

export class ReviewDto {
  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60750' }) _id: string;
  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60700' }) hotelId: string;
  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60730' }) bookingId: string;
  @ApiProperty({
    example: '6720f1c2a1b2c3d4e5f60100',
    description: "The author's user id, so a page can hide the Report button on the user's own review (GEN-09).",
  })
  userId: string;
  @ApiProperty({ example: 5 }) rating: number;
  @ApiProperty({ example: 'Lovely staff.' }) text: string;
  @ApiProperty({ example: 'Alice', description: '"Deleted user" if the author deactivated their account (ACC-12).' })
  authorName: string;
  @ApiProperty({ example: false, description: 'Hidden by an admin (GEN-10): shown only to its author and admins.' })
  isHidden: boolean;
  @ApiProperty() createdAt: Date;
  @ApiProperty() updatedAt: Date;
}

/** HTL-23: the traveller's review of one of their reservations, or null before they write one. */
export class MyReviewDto {
  @ApiProperty({ type: ReviewDto, nullable: true, description: 'null while the reservation has no review.' })
  review: ReviewDto | null;
}

export class HotelReviewsDto {
  @ApiProperty({ example: 4.5, nullable: true, description: 'Average of the visible ratings; null while unrated.' })
  ratingAvg: number | null;
  @ApiProperty({ example: 12 }) ratingCount: number;
  @ApiProperty({ type: [ReviewDto], description: 'Newest first.' }) items: ReviewDto[];
  @ApiProperty({ example: 1 }) page: number;
  @ApiProperty({ example: 10 }) limit: number;
  @ApiProperty({ example: 12 }) total: number;
  @ApiProperty({ example: 2 }) totalPages: number;
}
