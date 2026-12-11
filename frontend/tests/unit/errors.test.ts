// GEN-02, GEN-16: the backend error envelope becomes an ApiError with field errors.
import { expect, test } from '@playwright/test';
import { ApiError, errorMessage, isApiError, toApiError, UNEXPECTED_RESPONSE } from '../../lib/api/errors';

test('maps the validation envelope to field errors keyed by dotted path', () => {
  const error = toApiError(400, {
    statusCode: 400,
    error: 'Bad Request',
    code: 'VALIDATION_FAILED',
    message: 'Validation failed',
    details: [
      { field: 'email', messages: ['email must be an email'] },
      { field: 'passengers.0.fullName', messages: ['fullName should not be empty'] },
      { field: 'email', messages: ['email is taken'] },
    ],
    path: '/api/auth/register',
    timestamp: '2026-11-23T16:27:38.686Z',
  });
  expect(error).toBeInstanceOf(ApiError);
  expect(error.status).toBe(400);
  expect(error.code).toBe('VALIDATION_FAILED');
  expect(error.message).toBe('Validation failed');
  expect(error.fieldErrors).toEqual({
    email: ['email must be an email', 'email is taken'],
    'passengers.0.fullName': ['fullName should not be empty'],
  });
  expect(error.fieldError('email')).toBe('email must be an email');
  expect(error.fieldError('phone')).toBeUndefined();
});

test('keeps the code and message of a non-validation error', () => {
  const error = toApiError(423, { statusCode: 423, error: 'Locked', code: 'ACCOUNT_LOCKED', message: 'Try again in 15 minutes', path: '/', timestamp: '' });
  expect(error.code).toBe('ACCOUNT_LOCKED');
  expect(error.message).toBe('Try again in 15 minutes');
  expect(error.fieldErrors).toEqual({});
});

test('a body that is not the envelope gives an UNEXPECTED_RESPONSE error', () => {
  const error = toApiError(502, '<html>Bad gateway</html>');
  expect(error.code).toBe(UNEXPECTED_RESPONSE);
  expect(error.status).toBe(502);
});

test('errorMessage never leaks a raw error', () => {
  expect(errorMessage(new ApiError(404, 'NOT_FOUND', 'Flight not found'))).toBe('Flight not found');
  expect(errorMessage(new TypeError('x is undefined'))).toBe('Something went wrong. Please try again.');
  expect(isApiError(new Error('x'))).toBe(false);
});
