'use client';
// Owner: Member 8. GEN-16: the new-post page failed to load.
import { RouteError } from '@/components/blog/route-states';

export default function NewPostError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <RouteError title="We couldn't open the editor" error={error} reset={reset} width="prose" />;
}
