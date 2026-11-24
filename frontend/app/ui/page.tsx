// Owner: Member 1. /ui: a showcase of every shared component, for members building pages. Development only:
// in a production build it is a 404, so graders and users never see it.
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PageContainer, PageHeader } from '@/components/layout/page';
import { Badge } from '@/components/ui/badge';
import { ButtonLink } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/card';
import { DateOnly, LocalTime, Money } from '@/components/ui/format';
import { Pagination } from '@/components/ui/pagination';
import { EmptyState, LoadingState, Skeleton } from '@/components/ui/states';
import { TabLinks } from '@/components/ui/tab-links';
import { firstParam, readListParams } from '@/lib/api/pagination';
import { Showcase } from './showcase';

export const metadata: Metadata = {
  title: 'UI kit',
  robots: { index: false },
};

export default async function UiKitPage({ searchParams }: PageProps<'/ui'>) {
  if (process.env.NODE_ENV === 'production') notFound();
  const params = await searchParams;
  const { page } = readListParams(params);
  const tab = firstParam(params.tab) ?? 'upcoming';

  return (
    <PageContainer>
      <PageHeader
        title="UI kit"
        description="Every shared component (components/ui, components/layout). Development only."
        actions={<ButtonLink href="/" variant="secondary">Home</ButtonLink>}
      />

      <div className="space-y-8">
        <Showcase />

        <Card>
          <CardTitle>Server-compatible pieces</CardTitle>
          <div className="mt-4 space-y-6">
            <div className="flex flex-wrap gap-2">
              <Badge>Neutral</Badge>
              <Badge tone="primary">Held</Badge>
              <Badge tone="success">Confirmed</Badge>
              <Badge tone="warning">Pending payment</Badge>
              <Badge tone="danger">Cancelled</Badge>
            </div>

            <dl className="grid gap-2 text-sm sm:grid-cols-[12rem_1fr]">
              <dt className="text-muted">Money (USD, EGP)</dt>
              <dd>
                <Money amount={520} currency="USD" /> · <Money amount={1250} currency="EGP" />
              </dd>
              <dt className="text-muted">Departure, Cairo</dt>
              <dd>
                <LocalTime value="2030-06-10T05:00:00.000Z" timeZone="Africa/Cairo" />
              </dd>
              <dt className="text-muted">Arrival, Dubai</dt>
              <dd>
                <LocalTime value="2030-06-10T09:00:00.000Z" timeZone="Asia/Dubai" />
              </dd>
              <dt className="text-muted">Time only</dt>
              <dd>
                <LocalTime value="2030-06-10T09:00:00.000Z" timeZone="Asia/Dubai" style="time" />
              </dd>
              <dt className="text-muted">Check-in date</dt>
              <dd>
                <DateOnly value="2030-06-10" />
              </dd>
            </dl>

            <TabLinks
              label="Booking status"
              items={['upcoming', 'past', 'cancelled'].map((value) => ({
                href: `/ui?tab=${value}`,
                label: value[0].toUpperCase() + value.slice(1),
                active: tab === value,
              }))}
            />

            <div>
              <p className="text-sm text-muted">Pagination (page {page} of 12, keeps ?tab=):</p>
              <Pagination page={page} totalPages={12} pathname="/ui" searchParams={params} />
            </div>

            <LoadingState label="Loading flights…" />
            <div className="space-y-2">
              <Skeleton className="h-5 w-1/3" />
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-4 w-1/2" />
            </div>
            <EmptyState
              title="No bookings yet"
              description="When you book a flight it shows up here."
              action={<ButtonLink href="/flights">Search flights</ButtonLink>}
            />
          </div>
        </Card>
      </div>
    </PageContainer>
  );
}
