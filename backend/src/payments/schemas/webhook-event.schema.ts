// Owner: Member 6. PAY-01 (webhook idempotency).
// Stripe may deliver the same event more than once. The handler inserts the event ID first; a
// duplicate-key error means it was already processed, so the second delivery changes nothing.
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

@Schema({ collection: 'webhook_events', timestamps: false, versionKey: false })
export class WebhookEvent {
  /** Stripe event ID (evt_...). Being the _id makes it unique. */
  @Prop({ type: String, required: true })
  _id: string;

  /** e.g. "payment_intent.succeeded". */
  @Prop({ type: String, required: true })
  type: string;

  @Prop({ type: Date, required: true, default: () => new Date() })
  processedAt: Date;
}

export type WebhookEventDocument = HydratedDocument<WebhookEvent>;
export const WebhookEventSchema = SchemaFactory.createForClass(WebhookEvent);
