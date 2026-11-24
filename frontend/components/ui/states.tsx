// Owner: Member 1. Loading and empty states (GEN-04, GEN-16). Server-compatible. Error states are in
// ./error-state (a client component, because its "Try again" button needs the router).
//
//   if (data.items.length === 0) return <EmptyState title="No bookings yet" action={<ButtonLink href="/flights">Find a flight</ButtonLink>} />;
//   <Suspense fallback={<LoadingState label="Loading flights…" />}>...</Suspense>
//   <Skeleton className="h-6 w-40" />
import type { ReactNode } from 'react';
import { cx } from './cx';
import { Spinner } from './spinner';

export function LoadingState({ label = 'Loading…', className }: { label?: string; className?: string }) {
  return (
    <div role="status" aria-live="polite" className={cx('flex items-center justify-center gap-3 py-12 text-muted', className)}>
      <Spinner />
      <span>{label}</span>
    </div>
  );
}

/** A grey placeholder block while content loads. Give it a size: <Skeleton className="h-4 w-1/2" />. */
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cx('animate-pulse rounded-md bg-slate-200', className)} />;
}

export function EmptyState({
  title,
  description,
  action,
  className,
}: {
  title: string;
  description?: ReactNode;
  /** Usually a ButtonLink to the next step, e.g. "Search flights". */
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cx('rounded-lg border border-dashed border-border-strong bg-surface px-6 py-12 text-center', className)}>
      <h2 className="text-base font-semibold">{title}</h2>
      {description && <p className="mx-auto mt-1 max-w-md text-sm text-muted">{description}</p>}
      {action && <div className="mt-5 flex justify-center">{action}</div>}
    </div>
  );
}
