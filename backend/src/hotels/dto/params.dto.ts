// Owner: Member 5. Route parameters: malformed ids are a 400 VALIDATION_FAILED, never a 500.
import { ApiProperty } from '@nestjs/swagger';
import { IsMongoId } from 'class-validator';

export class HotelIdParamDto {
  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60700', description: 'Hotel id' })
  @IsMongoId()
  id: string;
}

export class RoomParamsDto extends HotelIdParamDto {
  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60718', description: 'Room id' })
  @IsMongoId()
  roomId: string;
}

export class HotelImageParamsDto extends HotelIdParamDto {
  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60719', description: 'Photo id (images[]._id)' })
  @IsMongoId()
  imageId: string;
}

export class ItineraryIdParamDto {
  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60740', description: 'Itinerary id' })
  @IsMongoId()
  id: string;
}
