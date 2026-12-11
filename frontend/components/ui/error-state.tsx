'use client';
// Owner: Member 1. An error message with "Try again" (GEN-16). Never hide a backend error to make a page
// "work": show its message here (ApiError.message is always safe to show).
//
// In a server page (the default retry re-renders the page with router.refresh()):
//   try { data = await serverFetch<Paginated<Booking>>('/bookings/flights') }
//   catch (error) { if (isApiError(error) && error.isNotFound) notFound(); return <ErrorState error={error} /> }
//
// In a client component: <ErrorState error={error} onRetry={load} />
import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { errorMessage } from '@/lib/api/errors';
import { Button } from './button';
import { cx } from './cx';

export interface ErrorStateProps {
  title?: string;
  /** The caught error: its message is shown when it is an ApiError, a generic one otherwise. */
  error?: unknown;
  /** Shown instead of the error's message. */
  message?: string;
  /** What "Try again" does. Default: re-render the current page from the server. */
  onRetry?: () => void;
  /** false hides "Try again" (e.g. when retrying cannot help, like a 403). */
  retry?: boolean;
  className?: string;
}

export function ErrorState({ title = 'Something went wrong', error, message, onRetry, retry = true, className }: ErrorStateProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const text = message ?? errorMessage(error);

  function handleRetry() {
    if (onRetry) onRetry();
    else startTransition(() => router.refresh());
  }

  return (
    <div role="alert" className={cx('rounded-lg border border-danger/30 bg-danger-soft px-6 py-8 text-center', className)}>
      <h2 className="text-base font-semibold text-danger">{title}</h2>
      <p className="mx-auto mt-1 max-w-md text-sm text-foreground">{text}</p>
      {retry && (
        <Button variant="secondary" size="sm" className="mt-4" loading={pending} onClick={handleRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}
