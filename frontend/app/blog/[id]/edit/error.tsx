'use client';
// Owner: Member 8. GEN-16: the edit page failed to load.
import { RouteError } from '@/components/blog/route-states';

export default function EditPostError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <RouteError title="We couldn't load this post for editing" error={error} reset={reset} width="prose" />;
}
