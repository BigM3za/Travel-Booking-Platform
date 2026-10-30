// Owner: Member 1 (shared). PAY-02, A-35.
// Embedded in FlightBooking and HotelBooking. Payment is refused while this is missing.
// policySnapshot is a copy of exactly what the user accepted, so the record stays valid even if the
// provider edits its policies later.
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { SchemaTypes } from 'mongoose';

@Schema({ _id: false })
export class PolicyAcceptance {
  @Prop({ type: Date, required: true })
  acceptedAt: Date;

  /** Flight: { cancellationTiers, baggagePolicy }. Hotel: { cancellationTiers, checkInTime, checkOutTime }. */
  @Prop({ type: SchemaTypes.Mixed, required: true })
  policySnapshot: Record<string, unknown>;
}

export const PolicyAcceptanceSchema = SchemaFactory.createForClass(PolicyAcceptance);
