'use client';
// Owner: Member 8. GEN-16: an author page failed to load.
import { RouteError } from '@/components/blog/route-states';

export default function AuthorError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <RouteError title="We couldn't load this author" error={error} reset={reset} />;
}
