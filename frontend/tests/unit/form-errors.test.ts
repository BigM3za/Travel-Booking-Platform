// GEN-02: backend field errors go next to the matching form fields; nothing is hidden.
import { expect, test } from '@playwright/test';
import { ApiError, networkError } from '../../lib/api/errors';
import { hasPath, planApiErrors } from '../../lib/forms/api-errors';

const values = { email: '', name: undefined, passengers: [{ fullName: '', passport: '' }], address: { city: '' } };

test('finds dotted paths, including array items and fields whose value is undefined', () => {
  expect(hasPath(values, 'email')).toBe(true);
  expect(hasPath(values, 'name')).toBe(true);
  expect(hasPath(values, 'passengers.0.fullName')).toBe(true);
  expect(hasPath(values, 'address.city')).toBe(true);
  expect(hasPath(values, 'passengers.1.fullName')).toBe(false);
  expect(hasPath(values, 'phone')).toBe(false);
  expect(hasPath(values, '')).toBe(false);
});

test('puts every known field error next to its field, with no top message', () => {
  const error = new ApiError(400, 'VALIDATION_FAILED', 'Validation failed', {
    email: ['email must be an email'],
    'passengers.0.fullName': ['fullName should not be empty', 'fullName is too short'],
  });
  expect(planApiErrors(error, values)).toEqual({
    fields: [
      { name: 'email', message: 'email must be an email' },
      { name: 'passengers.0.fullName', message: 'fullName should not be empty fullName is too short' },
    ],
  });
});

test('shows errors for fields the form does not have at the top, so nothing is hidden', () => {
  const error = new ApiError(400, 'VALIDATION_FAILED', 'Validation failed', {
    email: ['email must be an email'],
    phone: ['phone must be a valid phone number'],
  });
  expect(planApiErrors(error, values)).toEqual({
    fields: [{ name: 'email', message: 'email must be an email' }],
    root: 'Validation failed: phone must be a valid phone number',
  });
});

test('maps renamed fields', () => {
  const error = new ApiError(400, 'VALIDATION_FAILED', 'Validation failed', { cityId: ['cityId must be a string'] });
  expect(planApiErrors(error, { city: '' }, { cityId: 'city' }).fields).toEqual([{ name: 'city', message: 'cityId must be a string' }]);
});

test('errors that are not about a field go to the top of the form', () => {
  expect(planApiErrors(new ApiError(409, 'SEATS_UNAVAILABLE', 'Only 2 seats are left'), values)).toEqual({
    fields: [],
    root: 'Only 2 seats are left',
  });
  expect(planApiErrors(networkError(), values).root).toMatch(/Could not reach the server/);
  expect(planApiErrors(new Error('boom'), values)).toEqual({ fields: [], root: 'Something went wrong. Please try again.' });
});
