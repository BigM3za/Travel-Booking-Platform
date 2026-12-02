'use client';
// Owner: Member 6. PAY-01, HTL-17, FLT-23: while the result page waits for Stripe's signed webhook, re-render
// the server page every few seconds (router.refresh() re-reads the booking with the user's cookies). It never
// decides anything itself: only the booking status from the backend turns "waiting" into "confirmed".
import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';
import { Button } from '@/components/ui/button';
import { LoadingState } from '@/components/ui/states';
import { RESULT_POLL_LIMIT, RESULT_POLL_MS } from './checkout-utils';

export function ResultPoller() {
  const router = useRouter();
  const [polls, setPolls] = useState(0);
  const [pending, startTransition] = useTransition();
  const gaveUp = polls >= RESULT_POLL_LIMIT;

  useEffect(() => {
    if (gaveUp) return;
    const timer = window.setTimeout(() => {
      startTransition(() => router.refresh());
      setPolls((n) => n + 1);
    }, RESULT_POLL_MS);
    return () => window.clearTimeout(timer);
  }, [polls, gaveUp, router]);

  if (!gaveUp) return <LoadingState label="Waiting for Stripe to confirm your payment…" />;

  return (
    <div className="space-y-3 text-sm">
      <p>
        This is taking longer than usual. Your booking is confirmed only when Stripe tells our server the payment
        succeeded. You don&apos;t need to pay again: check again in a moment, or look for the confirmation notification.
      </p>
      <Button variant="secondary" size="sm" loading={pending} onClick={() => setPolls(0)}>
        Check again
      </Button>
    </div>
  );
}
