'use client';
// Owner: Member 8. GEN-16: the blog list failed to load.
import { RouteError } from '@/components/blog/route-states';

export default function BlogError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <RouteError title="We couldn't load the blog" error={error} reset={reset} />;
}
