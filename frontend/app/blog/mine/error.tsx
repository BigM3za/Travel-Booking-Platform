'use client';
// Owner: Member 8. GEN-16: the author's posts failed to load.
import { RouteError } from '@/components/blog/route-states';

export default function MyPostsError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <RouteError title="We couldn't load your posts" error={error} reset={reset} />;
}
