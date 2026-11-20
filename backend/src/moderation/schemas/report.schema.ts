// Owner: Member 8. GEN-09, GEN-10, A-32. See docs/contracts/content-moderation.md.
// A report points at a post, comment, review or itinerary by type and ID (a polymorphic reference,
// since the four live in different collections owned by Members 5, 7 and 8).
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { ContentType, ReportStatus } from '../../common/enums';

@Schema({ collection: 'reports', timestamps: true })
export class Report {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  reporterId: Types.ObjectId;

  @Prop({ type: String, required: true, enum: Object.values(ContentType) })
  targetType: ContentType;

  /** _id in posts, comments, reviews or itineraries, depending on targetType. */
  @Prop({ type: Types.ObjectId, required: true })
  targetId: Types.ObjectId;

  /** GEN-09: a reason is required. */
  @Prop({ type: String, required: true, trim: true, minlength: 1, maxlength: 500 })
  reason: string;

  @Prop({ type: String, required: true, enum: Object.values(ReportStatus), default: ReportStatus.OPEN })
  status: ReportStatus;

  /** The admin who resolved it (GEN-10). */
  @Prop({ type: Types.ObjectId, ref: 'User' })
  resolvedBy?: Types.ObjectId;

  @Prop({ type: Date })
  resolvedAt?: Date;

  @Prop({ type: String, trim: true, maxlength: 500 })
  resolutionNote?: string;

  createdAt: Date;
  updatedAt: Date;
}

export type ReportDocument = HydratedDocument<Report>;
export const ReportSchema = SchemaFactory.createForClass(Report);

// Uniqueness (GEN-09): one report per user per item.
ReportSchema.index({ reporterId: 1, targetType: 1, targetId: 1 }, { unique: true });
// GEN-10: open reports first, newest first; all reports about one item.
ReportSchema.index({ status: 1, createdAt: -1 });
ReportSchema.index({ targetType: 1, targetId: 1 });
