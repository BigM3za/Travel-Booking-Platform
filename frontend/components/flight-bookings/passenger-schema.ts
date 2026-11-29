// Owner: Member 4. FLT-19 passenger form rules (pure Zod, no React) so they can be unit-tested.
// These checks are a convenience only: the backend checks every rule again (age vs. type on the departure
// date, the airline's extra-bag limit, each leg's weight limit) and its errors are shown on the form.
import { z } from 'zod';

const YMD = /^\d{4}-\d{2}-\d{2}$/;

function isRealDate(value: string): boolean {
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

export const extraBagSchema = z.object({
  weightKg: z.number({ error: 'Enter the bag weight in kg' }).min(0.1, 'A bag must weigh at least 0.1 kg'),
});

export const passengerSchema = z.object({
  type: z.enum(['ADULT', 'CHILD', 'INFANT']),
  fullName: z.string().trim().min(1, 'Enter the full name as on the travel document').max(150, 'Use at most 150 characters'),
  dateOfBirth: z
    .string()
    .regex(YMD, 'Enter the date of birth')
    .refine(isRealDate, 'Enter a real date')
    // Same rule as the backend: compared with today's date in UTC.
    .refine((value) => value <= todayUtc(), 'Date of birth cannot be in the future'),
  documentNumber: z.string().trim().min(1, 'Enter the passport or ID number').max(30, 'Use at most 30 characters'),
  extraBags: z.array(extraBagSchema),
});

export type PassengerFormValue = z.input<typeof passengerSchema>;

/** The whole form. maxBagKg is the strictest weight limit across the booked legs (null when unknown). */
export function makePassengersFormSchema(maxBagKg: number | null) {
  return z
    .object({ passengers: z.array(passengerSchema).min(1) })
    .superRefine((values, context) => {
      if (maxBagKg === null) return;
      values.passengers.forEach((passenger, passengerIndex) => {
        passenger.extraBags.forEach((bag, bagIndex) => {
          if (bag.weightKg > maxBagKg) {
            context.addIssue({
              code: 'custom',
              path: ['passengers', passengerIndex, 'extraBags', bagIndex, 'weightKg'],
              message: `Each bag can weigh at most ${maxBagKg} kg`,
            });
          }
        });
      });
    });
}

export type PassengersFormValues = z.input<ReturnType<typeof makePassengersFormSchema>>;
