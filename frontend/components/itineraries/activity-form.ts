// Owner: Member 7. Browser-side activity validation and payload mirror ITN-10.
import { z } from 'zod';

export const activitySchema = z.object({
  name: z.string().trim().min(1, 'Enter an activity').max(150),
  description: z.string().max(2000),
  time: z.string().refine((value) => value === '' || /^([01]\d|2[0-3]):[0-5]\d$/.test(value), 'Use 24-hour time, HH:mm'),
  amount: z.string(),
  currency: z.string(),
}).transform(({ amount, currency, time, ...values }) => ({
  ...values,
  // UpdateActivityDto treats null as an explicit clear; omitting the field leaves the old time intact.
  time: time.trim() || null,
  ...(amount.trim() ? { cost: { amount: Number(amount), currency } } : { cost: null }),
}));
