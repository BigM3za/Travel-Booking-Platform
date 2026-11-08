// Owner: Member 3. FLT-01 airline profile + provider-status contract integration for Member 2.
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, Model } from 'mongoose';
import { CreateAirlineDto, UpdateAirlineDto } from './dto/airline.dto';
import { Airline, AirlineDocument } from './schemas/airline.schema';

@Injectable()
export class AirlinesService {
  constructor(@InjectModel(Airline.name) private readonly providers: Model<Airline>) {}

  /** FLT-01: an admin creates an airline. A duplicate code gives 409 DUPLICATE (unique index). */
  async create(dto: CreateAirlineDto): Promise<AirlineDocument> {
    return this.providers.create({ name: dto.name, code: dto.code });
  }

  /** FLT-01: read one airline. */
  async findOne(id: string): Promise<AirlineDocument> {
    const airline = await this.providers.findById(id);
    if (!airline) throw new NotFoundException({ code: 'AIRLINE_NOT_FOUND', message: 'Airline not found' });
    return airline;
  }

  /** FLT-01: the assigned moderator edits name and/or code. */
  async update(id: string, dto: UpdateAirlineDto): Promise<AirlineDocument> {
    const changes: Partial<Pick<Airline, 'name' | 'code'>> = {};
    if (dto.name !== undefined) changes.name = dto.name;
    if (dto.code !== undefined) changes.code = dto.code;
    if (Object.keys(changes).length === 0) {
      throw new BadRequestException({ code: 'NOTHING_TO_UPDATE', message: 'Send at least one of: name, code' });
    }
    const airline = await this.providers.findByIdAndUpdate(
      id,
      { $set: changes },
      { returnDocument: 'after', runValidators: true },
    );
    if (!airline) throw new NotFoundException({ code: 'AIRLINE_NOT_FOUND', message: 'Airline not found' });
    return airline;
  }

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