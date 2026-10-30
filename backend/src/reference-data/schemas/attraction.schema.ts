// Owner: Member 1. PDF 5.1, A-11, A-43. Seeded from Mock Data.xlsx Attractions.csv; read-only.
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

@Schema({ collection: 'attractions', timestamps: false, versionKey: false })
export class Attraction {
  /** Original Attractions.attraction_id, e.g. "att-1". */
  @Prop({ type: String, required: true })
  _id: string;

  @Prop({ type: String, required: true, unique: true })
  attractionId: string;

  @Prop({ type: String, required: true })
  name: string;

  /** References City._id. */
  @Prop({ type: String, required: true, ref: 'City' })
  cityId: string;
}

export type AttractionDocument = HydratedDocument<Attraction>;
export const AttractionSchema = SchemaFactory.createForClass(Attraction);

// GET /api/attractions?cityId=
AttractionSchema.index({ cityId: 1 });
