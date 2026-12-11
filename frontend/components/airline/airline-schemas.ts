// Owner: Member 3. FLT-01, FLT-08, FLT-09: browser checks of the airline forms. They mirror the backend DTOs
// (airline.dto.ts, airline-policy.dto.ts); the backend checks everything again. Numbers are typed as text and
// converted here, so an empty box is an error and not a silent 0.
import { z } from 'zod';

const whole = (message: string) => z.string().trim().regex(/^\d+$/, message).transform(Number);

/** FLT-01: name up to 100 characters, code 2-3 letters or digits (the backend upper-cases it). */
export const airlineProfileSchema = z.object({
  name: z.string().trim().min(1, 'Enter the airline name').max(100, 'At most 100 characters'),
  code: z
    .string()
    .trim()
    .transform((value) => value.toUpperCase())
    .pipe(z.string().regex(/^[A-Z0-9]{2,3}$/, 'Use 2-3 letters or digits, e.g. MS')),
});

/** FLT-08: price per extra bag in the platform currency EGP (more than 0, at most 2 decimals) and the most extra bags per passenger. */
export const baggagePolicySchema = z.object({
  extraBagPrice: z
    .string()
    .trim()
    .regex(/^\d+(\.\d{1,2})?$/, 'Enter a price with at most 2 decimals, e.g. 25 or 25.50')
    .transform(Number)
    .pipe(z.number().min(0.01, 'The price must be more than 0')),
  maxExtraBags: whole('Enter a whole number, 0 or more'),
});

/** FLT-09: one refund tier. "7 days or more before departure: 50% refund". */
export const cancellationTierSchema = z.object({
  daysBefore: whole('Enter a whole number of days, 0 or more'),
  refundPercent: z
    .string()
    .trim()
    .regex(/^\d+(\.\d+)?$/, 'Enter a percentage from 0 to 100')
    .transform(Number)
    .pipe(z.number().max(100, 'At most 100')),
});

/** FLT-09: the whole list replaces the saved one; an empty list means no refund. */
export const cancellationPolicySchema = z.object({
  tiers: z.array(cancellationTierSchema).max(20, 'At most 20 tiers'),
});
