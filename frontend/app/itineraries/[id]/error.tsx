'use client';

import { ErrorState } from '@/components/ui/error-state';

export default function ItineraryError({ error, retry }: { error: Error; retry: () => void }) {
  return <ErrorState title="We couldn't load this itinerary" error={error} onRetry={retry} />;
}
