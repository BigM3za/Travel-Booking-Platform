// Owner: Member 1 (shared). GEN-08, A-13.
// Embedded in Post, Activity, Hotel and Airline. Images are bounded (max 5, or 1 logo) and owned by
// their parent, so they are embedded. The file itself lives on disk under backend/uploads/.
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import { IMAGE_MIME_TYPES, MAX_IMAGE_BYTES } from '../constants';

@Schema({ _id: true, timestamps: false })
export class ImageRef {
  /** Used as :imageId in DELETE .../images/:imageId. */
  _id: Types.ObjectId;

  /** Public URL, e.g. /uploads/3f1c....png */
  @Prop({ type: String, required: true })
  url: string;

  @Prop({ type: String, required: true, enum: IMAGE_MIME_TYPES })
  mimeType: string;

  @Prop({ type: Number, required: true, min: 1, max: MAX_IMAGE_BYTES })
  sizeBytes: number;

  @Prop({ type: String, required: true })
  originalName: string;

  @Prop({ type: Date, required: true, default: () => new Date() })
  uploadedAt: Date;
}

export const ImageRefSchema = SchemaFactory.createForClass(ImageRef);
