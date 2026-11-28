import { z } from 'zod';

export const temporaryPassword = z
  .string()
  .regex(/^(?=.*[a-zA-Z])(?=.*\d).{8,}$/, 'Use at least 8 characters with a letter and a number')
  .refine((value) => new TextEncoder().encode(value).length <= 72, 'Use at most 72 UTF-8 bytes');
