// Owner: Member 3. Provider-status contract integration for Member 2.
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, Model } from 'mongoose';
import { Airline, AirlineDocument } from './schemas/airline.schema';
@Injectable()
export class AirlinesService {
  constructor(@InjectModel(Airline.name) private readonly providers: Model<Airline>) {}
  async setActive(id: string, isActive: boolean, session?: ClientSession): Promise<AirlineDocument> {
    const provider = await this.providers.findByIdAndUpdate(
      id,
      { $set: { isActive } },
      { returnDocument: 'after', runValidators: true, session },
    );
    if (!provider) throw new NotFoundException({ code: 'PROVIDER_NOT_FOUND', message: 'Provider not found' });
    return provider;
  }
}
