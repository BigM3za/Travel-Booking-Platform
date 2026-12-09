// Owner: Member 8. GEN-09, GEN-10: the admin's report queue. Open reports by default, newest first, with the
// reporter, the reason and a preview of the content; dismiss, hide, unhide or delete (each confirmed, GEN-03,
// and audit-logged by the backend, GEN-07). SSR: private, always-current data read with the admin's cookies on
// every request; the tab, type filter and page live in the URL (?status=&type=&page=). The admin layout and
// the backend both check the ADMIN role.
import type { Metadata } from 'next';
import Link from 'next/link';
import { PageContainer, PageHeader } from '@/components/layout/page';
import { Badge } from '@/components/ui/badge';
import { ButtonLink } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { cx } from '@/components/ui/cx';
import { LocalTime } from '@/components/ui/format';
import { Pagination } from '@/components/ui/pagination';
import { EmptyState } from '@/components/ui/states';
import { TabLinks } from '@/components/ui/tab-links';
import { ReportActions } from '@/components/moderation/report-actions';
import {
  CONTENT_LABEL,
  CONTENT_TYPES,
  REPORT_STATUS_BADGE,
  REPORT_TABS,
  contentHref,
  readReportListState,
  reportListHref,
  type AdminReport,
} from '@/components/moderation/moderation-utils';
import { serverFetch } from '@/lib/api/server-fetch';
import type { Paginated } from '@/lib/api/types';
import { requireRole } from '@/lib/auth/current-user';

export const metadata: Metadata = { title: 'Reports', robots: { index: false } };

export default async function AdminReportsPage({ searchParams }: PageProps<'/admin/reports'>) {
  await requireRole('ADMIN');
  const params = await searchParams;
  const state = readReportListState(params);
  const sort = state.status === 'OPEN' ? '-createdAt' : '-resolvedAt';
  const data = await serverFetch<Paginated<AdminReport>>('/admin/reports', {
    query: { status: state.status, targetType: state.targetType, page: state.page, sort },
  });
  const tabLabel = REPORT_TABS.find((tab) => tab.status === state.status)?.label.toLowerCase() ?? 'open';

  return (
    <PageContainer>
      <PageHeader
        title="Reports"
        description="Content travellers reported. Hidden content is visible only to its author and admins."
        actions={<ButtonLink href="/admin/audit-logs" variant="secondary">Audit log</ButtonLink>}
      />
      <TabLinks
        label="Report status"
        className="mb-4"
        items={REPORT_TABS.map((tab) => ({
          href: reportListHref({ status: tab.status, targetType: state.targetType }),
          label: tab.label,
          active: tab.status === state.status,
        }))}
      />
      <nav aria-label="Content type" className="mb-5 flex flex-wrap gap-2 text-sm">
        {[undefined, ...CONTENT_TYPES].map((type) => {
          const active = state.targetType === type;
          return (
            <Link
              key={type ?? 'all'}
              href={reportListHref({ status: state.status, targetType: type })}
              aria-current={active ? 'page' : undefined}
              className={cx(
                'inline-flex min-h-9 items-center rounded-full border px-3',
                active ? 'border-primary bg-primary-soft font-medium text-primary' : 'border-border-strong hover:bg-slate-50',
              )}
            >
              {type ? `${CONTENT_LABEL[type]}s` : 'All types'}
            </Link>
          );
        })}
      </nav>

      {data.items.length === 0 ? (
        data.total > 0 ? (
          <EmptyState
            title="No reports on this page"
            action={<ButtonLink href={reportListHref(state)} variant="secondary">Go to the first page</ButtonLink>}
          />
        ) : (
          <EmptyState
            title={state.status === 'OPEN' ? 'No open reports' : `No ${tabLabel} reports`}
            description={state.status === 'OPEN' ? 'Nothing is waiting for review. New reports appear here.' : undefined}
          />
        )
      ) : (
        <>
          <p className="mb-3 text-sm text-muted">
            {data.total} report{data.total === 1 ? '' : 's'}
          </p>
          <ul className="space-y-3">
            {data.items.map((report) => (
              <li key={report.id}>
                <ReportRow report={report} />
              </li>
            ))}
          </ul>
          <Pagination page={data.page} totalPages={data.totalPages} pathname="/admin/reports" searchParams={params} label="Report pages" />
        </>
      )}
    </PageContainer>
  );
}

function ReportRow({ report }: { report: AdminReport }) {
  const badge = REPORT_STATUS_BADGE[report.status];
  const href = report.status !== 'CONTENT_DELETED' && report.status !== 'CONTENT_HIDDEN' ? contentHref(report.targetType, report.targetId) : null;
  return (
    <Card className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Badge tone="neutral">{CONTENT_LABEL[report.targetType]}</Badge>
        <Badge tone={badge.tone}>{badge.label}</Badge>
        <span className="text-muted">
          Reported by{' '}
          {report.reporter.id ? (
            <Link href={`/authors/${report.reporter.id}`} className="font-medium text-foreground hover:underline">
              {report.reporter.name}
            </Link>
          ) : (
            <span className="font-medium text-foreground">{report.reporter.name}</span>
          )}{' '}
          on <LocalTime value={report.createdAt} timeZone="UTC" />
        </span>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <p className="text-xs font-medium tracking-wide text-subtle uppercase">Reason</p>
          <p className="mt-1 text-sm break-words whitespace-pre-line">{report.reason}</p>
        </div>
        <div>
          <p className="text-xs font-medium tracking-wide text-subtle uppercase">Reported content</p>
          {report.contentPreview === null ? (
            <p className="mt-1 text-sm text-muted italic">This content no longer exists.</p>
          ) : (
            <blockquote className="mt-1 border-l-2 border-border-strong pl-3 text-sm break-words">{report.contentPreview}</blockquote>
          )}
          {href && (
            <Link href={href} className="mt-1 inline-block text-sm font-medium text-primary hover:underline">
              Open the {CONTENT_LABEL[report.targetType].toLowerCase()}
            </Link>
          )}
        </div>
      </div>

      {report.status !== 'OPEN' && report.resolvedAt && (
        <p className="text-xs text-subtle">
          Closed <LocalTime value={report.resolvedAt} timeZone="UTC" />
          {report.resolutionNote && <> · Note: {report.resolutionNote}</>}
        </p>
      )}

      <ReportActions report={report} />
    </Card>
  );
}
