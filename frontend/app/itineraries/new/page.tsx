// Owner: Member 7. ITN-01: create an itinerary (SSR + client form).
import type { Metadata } from 'next';
import { PageContainer, PageHeader } from '@/components/layout/page';
import { Card } from '@/components/ui/card';
import { ItineraryCreateForm } from '@/components/itineraries/create-form';
import { requireRole } from '@/lib/auth/current-user';

export const metadata: Metadata = { title: 'Create itinerary', description: 'Start a private trip plan.' };

export default async function NewItineraryPage() {
  await requireRole('USER');
  return (
    <PageContainer width="narrow">
      <PageHeader title="Create itinerary" description="Start with a title, the countries you’ll visit, and your first day." />
      <Card><ItineraryCreateForm /></Card>
    </PageContainer>
  );
}
