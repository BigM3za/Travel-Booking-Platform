// Owner: Member 5. HTL-23: the review form's checks mirror the backend (rating a whole number 1-5, text optional
// and at most 1000 characters after trimming). Pure logic, no browser.
import { expect, test } from '@playwright/test';
import { charactersLeft, ratingLabel, REVIEW_TEXT_MAX, reviewSchema } from '../../components/hotels/review-schema';

const issues = (input: unknown) => {
  const result = reviewSchema.safeParse(input);
  return result.success ? {} : Object.fromEntries(result.error.issues.map((i) => [i.path.join('.'), i.message]));
};

test('a rating from 1 to 5 is required; the text is optional and trimmed', () => {
  expect(reviewSchema.parse({ rating: 5, text: '  Lovely staff  ' })).toEqual({ rating: 5, text: 'Lovely staff' });
  expect(reviewSchema.parse({ rating: 1, text: '' })).toEqual({ rating: 1, text: '' });
  for (const rating of [0, 6, 2.5, Number.NaN]) {
    expect(issues({ rating, text: '' })).toEqual({ rating: 'Choose a rating' });
  }
});

test('the text may be up to 1000 characters, counted after trimming like the backend', () => {
  expect(reviewSchema.safeParse({ rating: 4, text: 'a'.repeat(REVIEW_TEXT_MAX) }).success).toBe(true);
  expect(reviewSchema.safeParse({ rating: 4, text: `  ${'a'.repeat(REVIEW_TEXT_MAX)}  ` }).success).toBe(true);
  expect(issues({ rating: 4, text: 'a'.repeat(REVIEW_TEXT_MAX + 1) })).toEqual({ text: 'At most 1000 characters' });
  expect(charactersLeft('  hello  ')).toBe(995);
  expect(charactersLeft('a'.repeat(1003))).toBe(-3);
});

test('ratings are read out with their words', () => {
  expect(ratingLabel(5)).toBe('Excellent (5 of 5)');
  expect(ratingLabel(1)).toBe('Poor (1 of 5)');
});
