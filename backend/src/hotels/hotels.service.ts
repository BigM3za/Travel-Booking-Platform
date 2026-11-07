// Owner: Member 5. Provider-status contract integration for Member 2.
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, Model } from 'mongoose';
import { Hotel, HotelDocument } from './schemas/hotel.schema';
@Injectable()
export class HotelsService {
  constructor(@InjectModel(Hotel.name) private readonly providers: Model<Hotel>) {}
  async setActive(id: string, isActive: boolean, session?: ClientSession): Promise<HotelDocument> {
    const provider = await this.providers.findByIdAndUpdate(
      id,
      { $set: { isActive } },
      { returnDocument: 'after', runValidators: true, session },
    );
    if (!provider) throw new NotFoundException({ code: 'PROVIDER_NOT_FOUND', message: 'Provider not found' });
    return provider;
  }
}
