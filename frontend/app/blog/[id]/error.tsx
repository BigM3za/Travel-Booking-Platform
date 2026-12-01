'use client';
// Owner: Member 8. GEN-16: a post failed to load.
import { RouteError } from '@/components/blog/route-states';

export default function PostError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <RouteError title="We couldn't load this post" error={error} reset={reset} width="prose" />;
}
