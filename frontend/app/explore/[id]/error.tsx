'use client';
// Owner: Member 7. ITN-21/GEN-16: recoverable public itinerary error state.
import { ErrorState } from '@/components/ui/error-state';

export default function ExploreItineraryError({ error, retry }: { error: Error; retry: () => void }) {
  return <ErrorState title="We couldn't load this itinerary" error={error} onRetry={retry} />;
}
