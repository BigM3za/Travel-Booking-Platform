'use client';
// Owner: Member 8. GEN-16: the report queue failed to load.
import { RouteError } from '@/components/blog/route-states';

export default function ReportsError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <RouteError title="We couldn't load the reports" error={error} reset={reset} />;
}
