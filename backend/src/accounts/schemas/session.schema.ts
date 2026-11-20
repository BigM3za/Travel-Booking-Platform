// Owner: Member 2. ACC-06, ACC-19, A-15.
// One document per login. The refresh token lives only in an httpOnly cookie; only its hash is stored.
// Its own collection: a user can have several sessions (devices), and logout revokes one of them.
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, SchemaTypes, Types } from 'mongoose';

@Schema({ collection: 'sessions', timestamps: true })
export class Session {
  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', required: true })
  userId: Types.ObjectId;

  /** SHA-256 of the refresh token. The raw token is never stored. */
  @Prop({ type: String, required: true, select: false })
  refreshTokenHash: string;

  /** ACC-06: every authenticated request moves this forward (sliding 30-minute window). */
  @Prop({ type: Date, required: true })
  lastActivityAt: Date;

  /** lastActivityAt + 30 minutes. The session is invalid once this has passed. */
  @Prop({ type: Date, required: true })
  expiresAt: Date;

  /** ACC-06: set by logout (or by suspend/deactivate). A revoked session is invalid immediately. */
  @Prop({ type: Date, default: null })
  revokedAt: Date | null;

  @Prop({ type: String, maxlength: 300 })
  userAgent?: string;

  createdAt: Date;
  updatedAt: Date;
}

export type SessionDocument = HydratedDocument<Session>;
export const SessionSchema = SchemaFactory.createForClass(Session);

// Revoke all sessions of a user (suspension, deactivation, password change).
SessionSchema.index({ userId: 1, revokedAt: 1 });
// Housekeeping only: MongoDB deletes expired sessions. Validity is still checked in code on every
// request, because the TTL monitor runs only about once a minute. No inventory depends on this.
SessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
