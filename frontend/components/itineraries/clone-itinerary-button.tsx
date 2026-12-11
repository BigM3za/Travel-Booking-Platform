'use client';
// Owner: Member 7. ITN-21: clone a public itinerary into the signed-in traveller's private plans.
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { apiClient } from '@/lib/api/api-client';
import { errorMessage } from '@/lib/api/errors';
import { useAuth } from '@/lib/auth/auth-provider';
import { loginUrl } from '@/lib/auth/routes';
import type { Itinerary } from './types';

export function CloneItineraryButton({ itineraryId }: { itineraryId: string }) {
  const router = useRouter();
  const toast = useToast();
  const { status, user } = useAuth();
  const [saving, setSaving] = useState(false);

  if (status === 'authenticated' && user?.role !== 'USER') return null;

  async function clone() {
    if (status !== 'authenticated') {
      router.push(loginUrl(`${window.location.pathname}${window.location.search}`));
      return;
    }
    setSaving(true);
    try {
      const itinerary = await apiClient.post<Itinerary>(`/itineraries/${itineraryId}/clone`);
      toast.success('Itinerary copied to your plans');
      router.push(`/itineraries/${itinerary.id}`);
      router.refresh();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  return <Button onClick={() => void clone()} disabled={saving || status === 'loading'}>{saving ? 'Copying…' : 'Clone itinerary'}</Button>;
}
