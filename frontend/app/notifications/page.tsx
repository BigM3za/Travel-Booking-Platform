// Owner: Member 1. GEN-01: all my notifications, newest first, with an All / Unread tab and "Mark as read".
// SSR: private data read with the user's cookies on every request (never cached). The tab and the page live
// in the URL (?filter=unread&page=2), so the list is shareable and the tabs and pagination are plain links.
import type { Metadata } from 'next';
import Link from 'next/link';
import { PageContainer, PageHeader } from '@/components/layout/page';
import { MarkReadButton } from '@/components/notifications/mark-read-button';
import { notificationHref } from '@/components/notifications/notification-link';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { ErrorState } from '@/components/ui/error-state';
import { LocalTime } from '@/components/ui/format';
import { Pagination } from '@/components/ui/pagination';
import { EmptyState } from '@/components/ui/states';
import { TabLinks } from '@/components/ui/tab-links';
import { errorMessage } from '@/lib/api/errors';
import { firstParam, readListParams } from '@/lib/api/pagination';
import { serverFetch } from '@/lib/api/server-fetch';
import type { NotificationPage } from '@/lib/api/types';
import { requireUser } from '@/lib/auth/current-user';

// Private page: a title is enough (search engines never see it).
export const metadata: Metadata = { title: 'Notifications' };

const PATH = '/notifications';

export default async function NotificationsPage({ searchParams }: PageProps<'/notifications'>) {
  // Every role has notifications. Guests go to /login?returnTo=/notifications (proxy.ts + requireUser).
  await requireUser();

  const params = await searchParams;
  const unreadOnly = firstParam(params.filter) === 'unread';
  const { page } = readListParams(params);

  let data: NotificationPage;
  try {
    data = await serverFetch<NotificationPage>('/notifications', {
      query: { page, unread: unreadOnly ? true : undefined },
    });
  } catch (error) {
    // Expected API errors are shown with the backend's own message (conventions.md section 8).
    return (
      <PageContainer>
        <PageHeader title="Notifications" />
        <ErrorState title="We couldn't load your notifications" message={errorMessage(error)} />
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      <PageHeader
        title="Notifications"
        description={data.unreadCount === 0 ? 'You are all caught up.' : `${data.unreadCount} unread`}
      />
      <TabLinks
        label="Notification filter"
        className="mb-5"
        items={[
          { href: PATH, label: 'All', active: !unreadOnly },
          { href: `${PATH}?filter=unread`, label: `Unread (${data.unreadCount})`, active: unreadOnly },
        ]}
      />

      {data.items.length === 0 ? (
        data.total > 0 ? (
          <EmptyState
            title="Nothing on this page"
            action={
              <Link href={unreadOnly ? `${PATH}?filter=unread` : PATH} className="text-primary underline">
                Go to the first page
              </Link>
            }
          />
        ) : (
          <EmptyState
            title={unreadOnly ? 'No unread notifications' : 'No notifications yet'}
            description="Booking confirmations, cancellations, refunds, flight changes and account updates will appear here."
          />
        )
      ) : (
        <>
          <ul className="space-y-3">
            {data.items.map((n) => {
              const href = notificationHref(n.link);
              const unread = n.readAt === null;
              return (
                <li key={n.id}>
                  <Card className={unread ? 'flex flex-col gap-3 border-primary/40 sm:flex-row sm:items-start sm:justify-between' : 'flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between'}>
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-2 font-medium">
                        {href ? (
                          <Link href={href} className="hover:underline">
                            {n.title}
                          </Link>
                        ) : (
                          n.title
                        )}
                        {unread && <Badge tone="primary">New</Badge>}
                      </p>
                      <p className="mt-1 text-sm break-words text-muted">{n.message}</p>
                      <p className="mt-1 text-xs text-subtle">
                        <LocalTime value={n.createdAt} timeZone="UTC" />
                      </p>
                    </div>
                    {unread && <MarkReadButton id={n.id} title={n.title} />}
                  </Card>
                </li>
              );
            })}
          </ul>
          <Pagination page={data.page} totalPages={data.totalPages} pathname={PATH} searchParams={params} label="Notification pages" className="mt-6" />
        </>
      )}
    </PageContainer>
  );
}
