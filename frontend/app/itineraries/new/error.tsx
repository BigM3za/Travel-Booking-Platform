'use client';

import { ErrorState } from '@/components/ui/error-state';

export default function NewItineraryError({ error, retry }: { error: Error; retry: () => void }) {
  return <ErrorState title="We couldn't open the itinerary form" error={error} onRetry={retry} />;
}
