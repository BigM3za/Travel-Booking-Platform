import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean, IsEnum, IsMongoId } from 'class-validator';
import { BookingType } from '../../common/enums';

export class BookingTypeIdParamDto {
  @ApiProperty({ enum: BookingType }) @IsEnum(BookingType) type: BookingType;
  @ApiProperty({ example: '665f1c2a8b7e4f0012345678' }) @IsMongoId() id: string;
}

export class AcceptPoliciesDto {
  @ApiProperty({ example: true }) @IsBoolean() accepted: boolean;
}
