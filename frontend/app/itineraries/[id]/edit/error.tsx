'use client';

import { ErrorState } from '@/components/ui/error-state';

export default function EditItineraryError({ error, retry }: { error: Error; retry: () => void }) {
  return <ErrorState title="We couldn't load the itinerary editor" error={error} onRetry={retry} />;
}
