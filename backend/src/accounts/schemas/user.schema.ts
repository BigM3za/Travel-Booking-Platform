// Owner: Member 2. ACC-01, ACC-04, ACC-05, ACC-07a, ACC-09, ACC-12, ACC-13, ACC-14, ACC-15, ACC-16,
// ACC-18, GEN-13, A-16, A-17, A-18, A-41.
// One collection for every role. Admins exist only through the seed (ACC-18).
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, SchemaTypes, Types } from 'mongoose';
import { PLATFORM_CURRENCY, SUPPORTED_CURRENCIES } from '../../common/constants';
import { AccountStatus, ProviderType, Role } from '../../common/enums';

/**
 * ACC-13: a moderator manages exactly one airline or one hotel.
 * Embedded: it is 1:1 with the user, tiny, and read on every moderator request by the
 * ModeratorAssignmentGuard, so embedding avoids a second query.
 */
@Schema({ _id: false })
export class ModeratorAssignment {
  @Prop({ type: String, required: true, enum: Object.values(ProviderType) })
  providerType: ProviderType;

  /** Airline._id or Hotel._id, depending on providerType. */
  @Prop({ type: SchemaTypes.ObjectId, required: true })
  providerId: Types.ObjectId;
}
const ModeratorAssignmentSchema = SchemaFactory.createForClass(ModeratorAssignment);

const MODERATOR_PROVIDER: Partial<Record<Role, ProviderType>> = {
  [Role.AIRLINE_MODERATOR]: ProviderType.AIRLINE,
  [Role.HOTEL_MODERATOR]: ProviderType.HOTEL,
};

@Schema({ collection: 'users', timestamps: true })
export class User {
  /** A-41: trimmed, 1-100 characters. */
  @Prop({ type: String, required: true, trim: true, minlength: 1, maxlength: 100 })
  name: string;

  /** ACC-01: unique, case-insensitive (stored lowercase). */
  @Prop({ type: String, required: true, trim: true, lowercase: true })
  email: string;

  /** GEN-13: salted hash only (bcrypt or argon2). Never selected by default. */
  @Prop({ type: String, required: true, select: false })
  passwordHash: string;

  /** Never taken from the register body (ACC-18). */
  @Prop({ type: String, required: true, enum: Object.values(Role), default: Role.USER })
  role: Role;

  @Prop({ type: String, required: true, enum: Object.values(AccountStatus), default: AccountStatus.ACTIVE })
  status: AccountStatus;

  /** A-41: optional, E.164 style. */
  @Prop({ type: String, trim: true, match: /^\+[1-9]\d{6,14}$/ })
  phone?: string;

  /** ACC-09, ITN-18, A-07: display currency for itinerary budgets. */
  @Prop({ type: String, required: true, enum: SUPPORTED_CURRENCIES, default: PLATFORM_CURRENCY })
  preferredCurrency: string;

  /** ACC-01: the mandatory terms-and-privacy consent. Admins and moderators get it from seed or admin creation. */
  @Prop({ type: Date })
  termsAcceptedAt?: Date;

  /** ACC-07a, ACC-13, A-17: set by admin reset or moderator creation, cleared by change-password. */
  @Prop({ type: Boolean, required: true, default: false })
  mustChangePassword: boolean;

  /** ACC-05, A-16: consecutive failures; reset on a successful login. */
  @Prop({ type: Number, required: true, default: 0, min: 0 })
  failedLoginCount: number;

  /** ACC-05: locked while lockedUntil > now (15 minutes after the 5th failure). */
  @Prop({ type: Date, default: null })
  lockedUntil: Date | null;

  /** Required for (and only for) the two moderator roles; enforced by the pre-validate hook below. */
  @Prop({ type: ModeratorAssignmentSchema })
  moderatorAssignment?: ModeratorAssignment;

  /** ACC-15, ACC-16, ACC-12: when the current non-active status started. */
  @Prop({ type: Date, default: null })
  statusChangedAt: Date | null;

  @Prop({ type: Date, default: null })
  lastLoginAt: Date | null;

  createdAt: Date;
  updatedAt: Date;
}

export type UserDocument = HydratedDocument<User>;
export const UserSchema = SchemaFactory.createForClass(User);

// ACC-13: moderators need exactly one matching assignment; other roles must not have one.
// A hook (not a path validator) because path validators don't run when the field is missing.
UserSchema.pre('validate', function () {
  const expected = MODERATOR_PROVIDER[this.role];
  const assignment = this.moderatorAssignment;
  const valid = expected ? assignment?.providerType === expected : assignment == null;
  if (!valid) {
    this.invalidate(
      'moderatorAssignment',
      'Moderators need exactly one matching provider assignment; other roles must not have one (ACC-13).',
    );
  }
});

// Uniqueness (ACC-01): emails are stored lowercase, so a plain unique index is case-insensitive.
UserSchema.index({ email: 1 }, { unique: true });
// ACC-14: admin list filtered by role and status, newest first.
UserSchema.index({ role: 1, status: 1, createdAt: -1 });
// A-19: find the moderators of a provider to notify them.
UserSchema.index(
  { 'moderatorAssignment.providerType': 1, 'moderatorAssignment.providerId': 1 },
  { partialFilterExpression: { moderatorAssignment: { $exists: true } } },
);
