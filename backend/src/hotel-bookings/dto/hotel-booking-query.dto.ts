import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsMongoId, IsOptional } from 'class-validator';
import { ListQueryDto } from '../../common/dto/list-query.dto';
import { BookingStatus } from '../../common/enums';

export class HotelBookingListQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ enum: ['UPCOMING', 'PAST', 'CANCELLED'] })
  @IsOptional() @IsIn(['UPCOMING', 'PAST', 'CANCELLED'])
  group?: 'UPCOMING' | 'PAST' | 'CANCELLED';

  @ApiPropertyOptional({ enum: [BookingStatus.EXPIRED] })
  @IsOptional() @IsIn([BookingStatus.EXPIRED])
  status?: BookingStatus.EXPIRED;
}

export class HotelBookingIdParamDto {
  @ApiProperty({ example: '665f1c2a8b7e4f0012345678' })
  @IsMongoId()
  id: string;
}
