import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMinSize, IsArray, IsDateString, IsInt, IsMongoId, IsOptional, Max, Min, ValidateNested } from 'class-validator';

export class HotelBookingRoomDto {
  @ApiProperty() @IsMongoId() roomId: string;
  @ApiProperty({ minimum: 0 }) @IsInt() @Min(0) adults: number;
  @ApiProperty({ type: [Number], example: [8], required: false }) @IsOptional() @IsArray() @IsInt({ each: true }) @Min(0, { each: true }) @Max(17, { each: true }) childrenAges?: number[];
}

export class CreateHotelBookingDto {
  @ApiProperty() @IsMongoId() hotelId: string;
  @ApiProperty({ format: 'date' }) @IsDateString() checkIn: string;
  @ApiProperty({ format: 'date' }) @IsDateString() checkOut: string;
  @ApiProperty({ type: [HotelBookingRoomDto] }) @IsArray() @ArrayMinSize(1) @ValidateNested({ each: true }) @Type(() => HotelBookingRoomDto) rooms: HotelBookingRoomDto[];
}
