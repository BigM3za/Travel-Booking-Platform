/// <reference types="multer" />
// Owner: Member 3. FLT-01, GEN-08, A-306: one airline logo, replaced on every upload.
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { UploadsService } from '../uploads/uploads.service';
import { Airline, AirlineDocument } from './schemas/airline.schema';

@Injectable()
export class AirlineLogoService {
  constructor(
    @InjectModel(Airline.name) private readonly airlineModel: Model<Airline>,
    private readonly uploads: UploadsService,
  ) {}

  /** Stores the new logo, saves it on the airline, then deletes the previous file (if any). */
  async setLogo(airlineId: string, file: Express.Multer.File | undefined): Promise<AirlineDocument> {
    const current = await this.airlineModel.findById(airlineId).lean();
    if (!current) throw new NotFoundException({ code: 'AIRLINE_NOT_FOUND', message: 'Airline not found' });

    // Validates type (by signature), size and presence: 400 / 413 on failure. Nothing is stored then.
    const image = await this.uploads.saveImage(file);

    const updated = await this.airlineModel.findByIdAndUpdate(
      airlineId,
      { $set: { logo: { ...image, uploadedAt: new Date() } } },
      { returnDocument: 'after', runValidators: true },
    );
    if (!updated) {
      // The airline disappeared in between: do not leave an orphan file behind.
      await this.uploads.deleteImageFile(image.url);
      throw new NotFoundException({ code: 'AIRLINE_NOT_FOUND', message: 'Airline not found' });
    }
    if (current.logo?.url) await this.uploads.deleteImageFile(current.logo.url);
    return updated;
  }
}