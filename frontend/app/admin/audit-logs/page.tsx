import { AdminList, humanize } from '@/components/accounts/admin/list';
import { LocalTime } from '@/components/ui/format';

type Entry = {
  id: string;
  actorId: string;
  actorRole: string;
  action: string;
  targetType: string;
  targetId: string;
  createdAt: string;
  details?: Record<string, unknown>;
};

export default async function AuditPage({ searchParams }: PageProps<'/admin/audit-logs'>) {
  return (
    <AdminList<Entry>
      title="Audit log"
      pathname="/admin/audit-logs"
      endpoint="/admin/audit-logs"
      params={await searchParams}
      filters={[
        { name: 'action', label: 'Action code' },
        { name: 'actorId', label: 'Actor ID' },
        { name: 'targetType', label: 'Target type' },
        { name: 'targetId', label: 'Target ID' },
        { name: 'from', label: 'From (UTC)', type: 'date' },
        { name: 'to', label: 'Through (UTC)', type: 'date' },
      ]}
      render={(entry) => (
        <>
          <h2 className="font-semibold">{humanize(entry.action)}</h2>
          <p className="text-sm text-muted">
            <LocalTime value={entry.createdAt} />
          </p>
          <dl className="mt-2 grid gap-x-3 sm:grid-cols-[auto_1fr]">
            <dt>Actor</dt>
            <dd>
              {humanize(entry.actorRole)} · {entry.actorId}
            </dd>
            <dt>Target</dt>
            <dd>
              {humanize(entry.targetType)} · {entry.targetId}
            </dd>
          </dl>
          {entry.details && Object.keys(entry.details).length > 0 && (
            <details className="mt-2">
              <summary>Details</summary>
              <pre className="whitespace-pre-wrap break-all text-sm">
                {JSON.stringify(entry.details, null, 2)}
              </pre>
            </details>
          )}
        </>
      )}
    />
  );
}
