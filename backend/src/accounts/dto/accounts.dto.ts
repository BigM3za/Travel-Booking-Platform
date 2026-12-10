import { ApiProperty, ApiPropertyOptional, PartialType, PickType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  Equals,
  IsBoolean,
  IsDate,
  IsEmail,
  IsEnum,
  IsIn,
  IsMongoId,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
  ValidateNested,
  ValidateBy,
} from 'class-validator';
import { SUPPORTED_CURRENCIES } from '../../common/constants';
import { ListQueryDto } from '../../common/dto/list-query.dto';
import { AccountStatus, BookingStatus, ProviderType, Role } from '../../common/enums';
import { PASSWORD_RULE, PASSWORD_RULE_MESSAGE } from '../../common/security/password';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const normalizeEmail = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

// bcrypt uses at most 72 bytes. Reject longer inputs instead of accepting two equivalent passwords.
function Password() {
  return ValidateBy({
    name: 'password',
    validator: {
      validate: (value: unknown) =>
        typeof value === 'string' && PASSWORD_RULE.test(value) && Buffer.byteLength(value, 'utf8') <= 72,
      defaultMessage: () => `${PASSWORD_RULE_MESSAGE}; maximum 72 UTF-8 bytes`,
    },
  });
}
export class ProfileFieldsDto {
  @ApiProperty({ example: 'Ziad Abdou', maxLength: 100 })
  @Transform(trim)
  @IsString()
  @Length(1, 100)
  name: string;

  @ApiProperty({
    type: String,
    example: '+201001234567',
    nullable: true,
    description: 'Send null to clear the saved phone number.',
  })
  @IsOptional()
  @IsString()
  @Matches(/^\+[1-9]\d{6,14}$/)
  phone: string | null;

  @ApiProperty({ example: 'EGP', enum: SUPPORTED_CURRENCIES })
  @IsIn(SUPPORTED_CURRENCIES)
  preferredCurrency: string;
}
export class UpdateProfileDto extends PartialType(ProfileFieldsDto, { skipNullProperties: false }) {}

export class RegisterDto {
  @ApiProperty({ example: 'Ziad Abdou' })
  @Transform(trim)
  @IsString()
  @Length(1, 100)
  name: string;

  @ApiProperty({ example: 'ziad@example.com' })
  @Transform(normalizeEmail)
  @IsEmail()
  @MaxLength(254)
  email: string;

  @ApiProperty({ example: 'Travel2026!', minLength: 8, maxLength: 72, writeOnly: true })
  @Password()
  password: string;

  @ApiProperty({ example: true, description: 'Explicit acceptance of terms and privacy policy.' })
  @IsBoolean()
  @Equals(true)
  acceptTerms: boolean;
}
export class LoginDto {
  @ApiProperty({ example: 'ziad@example.com' })
  @Transform(normalizeEmail)
  @IsEmail()
  @MaxLength(254)
  email: string;

  @ApiProperty({ example: 'Travel2026!', writeOnly: true })
  @IsString()
  @Length(1, 72)
  password: string;
}
export class ChangePasswordDto {
  @ApiProperty({ example: 'Travel2026!', writeOnly: true })
  @IsString()
  @Length(1, 72)
  currentPassword: string;

  @ApiProperty({ example: 'NewTravel2026!', writeOnly: true })
  @Password()
  newPassword: string;
}
export class TemporaryPasswordDto {
  @ApiProperty({ example: 'Temporary2026!', writeOnly: true })
  @Password()
  temporaryPassword: string;
}
export class AssignmentDto {
  @ApiProperty({ enum: ProviderType, example: ProviderType.AIRLINE })
  @IsEnum(ProviderType)
  providerType: ProviderType;

  @ApiProperty({ example: '507f1f77bcf86cd799439011' })
  @IsMongoId()
  providerId: string;
}
export class CreateModeratorDto extends TemporaryPasswordDto {
  @ApiProperty({ example: 'Airline Moderator' })
  @Transform(trim)
  @IsString()
  @Length(1, 100)
  name: string;

  @ApiProperty({ example: 'moderator@example.com' })
  @Transform(normalizeEmail)
  @IsEmail()
  @MaxLength(254)
  email: string;

  @ApiProperty({ enum: [Role.AIRLINE_MODERATOR, Role.HOTEL_MODERATOR], example: Role.AIRLINE_MODERATOR })
  @IsIn([Role.AIRLINE_MODERATOR, Role.HOTEL_MODERATOR])
  role: Role;

  @ApiProperty({ type: AssignmentDto })
  @ValidateNested()
  @Type(() => AssignmentDto)
  @ValidateBy({
    name: 'assignmentRequired',
    validator: { validate: (v: unknown) => v != null, defaultMessage: () => 'moderatorAssignment is required' },
  })
  moderatorAssignment: AssignmentDto;
}
export class ConfirmationDto {
  @ApiProperty({ example: true }) @IsBoolean() @Equals(true) confirm: boolean;
}
export class IdParamDto {
  @ApiProperty({ example: '507f1f77bcf86cd799439011' }) @IsMongoId() id: string;
}
export class ProviderParamDto extends IdParamDto {
  @ApiProperty({ enum: ['airline', 'hotel'], example: 'airline' }) @IsIn(['airline', 'hotel']) type:
    'airline' | 'hotel';
}
export class AccountsQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ description: 'Part of the name or email, case-insensitive.' }) @IsOptional() @IsString() @MaxLength(100) search?: string;
  @ApiPropertyOptional({ enum: Role }) @IsOptional() @IsEnum(Role) role?: Role;
  @ApiPropertyOptional({ enum: AccountStatus }) @IsOptional() @IsEnum(AccountStatus) status?: AccountStatus;
}
export class BookingsQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ enum: ['flight', 'hotel'] }) @IsOptional() @IsIn(['flight', 'hotel']) type?:
    'flight' | 'hotel';
  @ApiPropertyOptional({ enum: BookingStatus }) @IsOptional() @IsEnum(BookingStatus) status?: BookingStatus;
  @ApiPropertyOptional({
    example: '2026-11-01T00:00:00.000Z',
    description: 'Inclusive travel start (flight departure or hotel check-in).',
  })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  from?: Date;
  @ApiPropertyOptional({ example: '2026-12-01T00:00:00.000Z' }) @IsOptional() @Type(() => Date) @IsDate() to?: Date;
}
export class AccountDto {
  @ApiProperty({ example: '507f1f77bcf86cd799439011' }) id: string;
  @ApiProperty({ example: 'Ziad Abdou' }) name: string;
  @ApiProperty({ example: 'ziad@example.com' }) email: string;
  @ApiProperty({ enum: Role, example: Role.USER }) role: Role;
  @ApiProperty({ enum: AccountStatus, example: AccountStatus.ACTIVE }) status: AccountStatus;
  @ApiPropertyOptional({ example: '+201001234567' }) phone?: string;
  @ApiProperty({ example: 'USD' }) preferredCurrency: string;
  @ApiProperty({ example: false }) mustChangePassword: boolean;
  @ApiPropertyOptional({ type: AssignmentDto }) moderatorAssignment?: AssignmentDto;
  @ApiProperty({ example: '2026-11-07T10:00:00.000Z' }) createdAt: Date;
}
export class MessageDto {
  @ApiProperty({ example: 'Logged out' }) message: string;
}
export class BookingSummaryDto {
  @ApiProperty({ example: '507f1f77bcf86cd799439011' }) id: string;
  @ApiProperty({ enum: ['flight', 'hotel'], example: 'flight' }) type: string;
  @ApiPropertyOptional({ example: 'TBP12345' }) reference?: string;
  @ApiProperty({ example: { id: '507f1f77bcf86cd799439012', name: 'Ziad Abdou', email: 'ziad@example.com' } })
  user: object;
  @ApiProperty({ example: [{ id: '507f1f77bcf86cd799439013', name: 'Demo Airline' }] }) providers: object[];
  @ApiProperty({ example: '2026-12-01T10:00:00.000Z' }) startAt: Date;
  @ApiProperty({ example: '2026-12-01T14:00:00.000Z' }) endAt: Date;
  @ApiProperty({ example: 100 }) amount: number;
  @ApiProperty({ example: 'USD' }) currency: string;
  @ApiProperty({ enum: BookingStatus, example: BookingStatus.CONFIRMED }) status: BookingStatus;
  @ApiProperty({ example: '2026-11-07T10:00:00.000Z' }) createdAt: Date;
}

export class ProviderStatusDto {
  @ApiProperty({ example: '507f1f77bcf86cd799439011' }) id: string;
  @ApiProperty({ enum: ['airline', 'hotel'], example: 'airline' }) type: string;
  @ApiProperty({ example: 'Demo Airline' }) name: string;
  @ApiProperty({ example: false }) isActive: boolean;
}

export class AccountListItemDto extends PickType(AccountDto, [
  'id',
  'name',
  'email',
  'role',
  'status',
  'createdAt',
] as const) {}
