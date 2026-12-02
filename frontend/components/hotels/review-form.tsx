'use client';
// Owner: Member 5. HTL-23: the traveller rates a Completed stay (1-5 stars, optional text up to 1000 characters),
// then can edit or delete the review. Used on Member 6's reservation page through <BookingReview> (server),
// which loads the current review; this part runs in the browser. The backend decides who may review what
// (only the owner of a Completed reservation, once): its errors are shown, never hidden (GEN-02, GEN-13).
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Controller } from 'react-hook-form';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { ConfirmButton } from '@/components/ui/confirm-dialog';
import { DateOnly } from '@/components/ui/format';
import { FormError, FormField, SubmitButton, errorAt, useApiForm } from '@/components/ui/form';
import { Textarea } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { apiClient } from '@/lib/api/api-client';
import { RATING_LABELS, charactersLeft, ratingLabel, reviewSchema } from './review-schema';
import type { Review } from './types';

/** Five radio buttons drawn as stars: arrow keys move between them, and each is read out as "4 stars, Very good". */
function StarInput({
  value,
  onChange,
  onBlur,
  name,
  invalid,
}: {
  value: number;
  onChange: (value: number) => void;
  onBlur: () => void;
  name: string;
  invalid: boolean;
}) {
  return (
    <div className="flex items-center gap-1" role="radiogroup" aria-label="Your rating" aria-invalid={invalid || undefined}>
      {RATING_LABELS.map((label, index) => {
        const stars = index + 1;
        return (
          <label key={stars} className="cursor-pointer rounded-md p-1 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary">
            <input
              type="radio"
              name={name}
              value={stars}
              checked={value === stars}
              onChange={() => onChange(stars)}
              onBlur={onBlur}
              className="sr-only"
              aria-label={`${stars} ${stars === 1 ? 'star' : 'stars'}, ${label}`}
            />
            <span aria-hidden="true" className={`text-3xl leading-none ${stars <= value ? 'text-amber-500' : 'text-slate-300'}`}>
              ★
            </span>
          </label>
        );
      })}
      <span className="ml-2 text-sm text-muted" aria-hidden="true">
        {value >= 1 ? RATING_LABELS[value - 1] : 'Not rated yet'}
      </span>
    </div>
  );
}

function Stars({ rating }: { rating: number }) {
  return (
    <span role="img" aria-label={ratingLabel(rating)} className="text-xl text-amber-500">
      {'★'.repeat(rating)}
      <span className="text-slate-300">{'★'.repeat(5 - rating)}</span>
    </span>
  );
}

function ReviewEditor({
  bookingId,
  review,
  onSaved,
  onCancel,
}: {
  bookingId: string;
  review: Review | null;
  onSaved: (review: Review) => void;
  onCancel?: () => void;
}) {
  const toast = useToast();
  const form = useApiForm({
    schema: reviewSchema,
    defaultValues: { rating: review?.rating ?? 0, text: review?.text ?? '' },
    onSubmit: async (values) => {
      const saved = review
        ? await apiClient.patch<Review>(`/reviews/${review.id}`, { body: values })
        : await apiClient.post<Review>(`/hotel-bookings/${bookingId}/review`, { body: values });
      toast.success(review ? 'Review updated' : 'Thanks for your review');
      onSaved(saved);
    },
  });
  const { errors } = form.formState;
  const text = form.watch('text') ?? '';
  const left = charactersLeft(text);

  return (
    <form onSubmit={form.submit} noValidate aria-label={review ? 'Edit your review' : 'Review your stay'} className="space-y-4">
      <FormError form={form} />
      <FormField label="Your rating" error={errorAt(errors, 'rating')} required>
        <Controller
          name="rating"
          control={form.control}
          render={({ field, fieldState }) => (
            <StarInput
              name={field.name}
              value={field.value}
              onChange={field.onChange}
              onBlur={field.onBlur}
              invalid={Boolean(fieldState.error)}
            />
          )}
        />
      </FormField>
      <FormField
        label="Your review (optional)"
        error={errorAt(errors, 'text')}
        hint={left >= 0 ? `${left} characters left` : `${-left} characters too many`}
      >
        <Textarea rows={5} placeholder="What did you like? What could be better?" {...form.register('text')} />
      </FormField>
      <div className="flex flex-wrap gap-2">
        <SubmitButton form={form}>{review ? 'Save changes' : 'Submit review'}</SubmitButton>
        {onCancel && (
          <Button type="button" variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}

export interface ReviewFormProps {
  /** The Completed reservation being reviewed. */
  bookingId: string;
  /** The traveller's current review of it (GET /api/hotel-bookings/:id/review), or null. */
  review: Review | null;
}

/** HTL-23: write, show, edit and delete the traveller's review of one Completed reservation. */
export function ReviewForm({ bookingId, review }: ReviewFormProps) {
  const router = useRouter();
  // Starts from the server's copy, then follows the API's answers, so a refresh arriving mid-edit never
  // throws the visitor out of the form.
  const [current, setCurrent] = useState(review);
  const [editing, setEditing] = useState(false);

  const saved = (next: Review) => {
    setCurrent(next);
    setEditing(false);
    router.refresh(); // the rest of the page (and the hotel's rating) reads the new state
  };

  if (!current || editing) {
    return <ReviewEditor bookingId={bookingId} review={current} onSaved={saved} onCancel={current ? () => setEditing(false) : undefined} />;
  }

  return (
    <div className="space-y-3">
      {current.isHidden && (
        <Alert tone="warning">
          An admin hid this review after a report. Only you and admins can see it, and it doesn&apos;t count in the hotel&apos;s rating.
        </Alert>
      )}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Stars rating={current.rating} />
        <span className="text-sm text-muted">
          {RATING_LABELS[current.rating - 1]} · <DateOnly value={current.createdAt} />
          {current.updatedAt !== current.createdAt && ' (edited)'}
        </span>
      </div>
      {current.text ? (
        <p className="whitespace-pre-line break-words">{current.text}</p>
      ) : (
        <p className="text-sm text-subtle">Rating only, no written review.</p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" size="sm" onClick={() => setEditing(true)}>
          Edit review
        </Button>
        <ConfirmButton
          size="sm"
          title="Delete your review?"
          description="Your rating and text are removed and the hotel's average is recalculated. You can write a new review afterwards."
          confirmLabel="Delete review"
          successMessage="Review deleted"
          onConfirm={async () => {
            await apiClient.delete(`/reviews/${current.id}`);
            setCurrent(null);
            router.refresh();
          }}
        >
          Delete review
        </ConfirmButton>
      </div>
    </div>
  );
}
