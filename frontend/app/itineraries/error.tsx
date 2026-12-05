'use client';

import { ErrorState } from '@/components/ui/error-state';

export default function ItinerariesError({ error, retry }: { error: Error; retry: () => void }) {
  return <ErrorState title="We couldn't load your itineraries" error={error} onRetry={retry} />;
}
