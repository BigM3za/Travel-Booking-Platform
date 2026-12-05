'use client';
// Owner: Member 7. ITN-21/GEN-16: recoverable search page error state.
import { ErrorState } from '@/components/ui/error-state';

export default function ExploreError({ error, retry }: { error: Error; retry: () => void }) {
  return <ErrorState title="We couldn't load public itineraries" error={error} onRetry={retry} />;
}
