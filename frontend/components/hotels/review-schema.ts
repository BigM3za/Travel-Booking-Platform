// Owner: Member 5. HTL-23: the review form's checks, mirroring the backend's CreateReviewDto/UpdateReviewDto
// (rating a whole number from 1 to 5; text optional, at most 1000 characters after trimming). Pure, unit-tested in
// tests/unit/hotels-review.test.ts. The backend checks everything again.
import { z } from 'zod';

/** backend LIMITS.reviewTextMax. */
export const REVIEW_TEXT_MAX = 1000;

export const RATING_LABELS = ['Poor', 'Fair', 'Good', 'Very good', 'Excellent'] as const;

export const reviewSchema = z.object({
  rating: z
    .number({ error: 'Choose a rating' })
    .int({ error: 'Choose a rating' })
    .min(1, { error: 'Choose a rating' })
    .max(5, { error: 'Choose a rating' }),
  text: z.string().trim().max(REVIEW_TEXT_MAX, { error: `At most ${REVIEW_TEXT_MAX} characters` }),
});

export type ReviewValues = z.output<typeof reviewSchema>;

/** "Excellent (5 of 5)", for screen readers and the review summary. */
export function ratingLabel(rating: number): string {
  const label = RATING_LABELS[rating - 1];
  return label ? `${label} (${rating} of 5)` : `${rating} of 5`;
}

/** Characters left, counted the way the backend counts them (after trimming). */
export function charactersLeft(text: string): number {
  return REVIEW_TEXT_MAX - text.trim().length;
}
