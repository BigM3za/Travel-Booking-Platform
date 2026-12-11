'use client';
// Owner: Member 8. GEN-16: a tag page failed to load.
import { RouteError } from '@/components/blog/route-states';

export default function TagError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <RouteError title="We couldn't load this tag" error={error} reset={reset} />;
}
