'use client';
// Owner: Member 8. GEN-10: the admin's buttons on one report in /admin/reports. Every action asks for
// confirmation first (GEN-03) and is audit-logged by the backend (GEN-07).
//
// - Open report: Dismiss (closes this report only), Hide or Delete the content (closes every open report about
//   it), through PATCH /api/admin/reports/:id with an optional note.
// - Closed report: Hide, Unhide or Delete the content directly (PATCH /api/admin/content/:type/:id/hide,
//   DELETE /api/admin/content/:type/:id).
// Afterwards the cached public page of the content is refreshed, so hidden content disappears at once.
import { useRouter } from 'next/navigation';
import { useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { ConfirmButton, ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Textarea } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { apiClient } from '@/lib/api/api-client';
import { revalidateBlogPages } from '@/components/blog/revalidate';
import {
  CONTENT_LABEL,
  contentPath,
  moderationMessage,
  reportRowActions,
  type AdminReport,
  type ModerationResult,
  type ReportAction,
} from './moderation-utils';

const NOTE_MAX = 500;

export function ReportActions({ report }: { report: AdminReport }) {
  const router = useRouter();
  const toast = useToast();
  const allowed = reportRowActions(report);
  const what = CONTENT_LABEL[report.targetType].toLowerCase();

  async function after(result: ModerationResult) {
    toast.success(moderationMessage(result));
    if (result.action !== 'REPORT_DISMISSED') {
      await revalidateBlogPages(
        report.targetType === 'POST'
          ? { postId: report.targetId, allAuthors: true }
          : report.targetType === 'ITINERARY'
            ? { itineraryId: report.targetId }
            : {},
      );
    }
    router.refresh();
  }

  async function resolve(action: ReportAction, note: string) {
    const result = await apiClient.patch<ModerationResult>(`/admin/reports/${report.id}`, {
      body: { action, ...(note.trim() ? { note: note.trim() } : {}) },
    });
    await after(result);
  }

  async function setHidden(hidden: boolean) {
    const result = await apiClient.patch<ModerationResult>(`${contentPath(report.targetType, report.targetId)}/hide`, {
      body: { hidden },
    });
    await after(result);
  }

  async function remove() {
    const result = await apiClient.delete<ModerationResult>(contentPath(report.targetType, report.targetId));
    await after(result);
  }

  if (!allowed.resolve && !allowed.hide && !allowed.unhide && !allowed.remove) return null;

  return (
    <div className="flex flex-wrap gap-2">
      {allowed.resolve && (
        <>
          <NoteConfirm
            label="Dismiss"
            variant="secondary"
            tone="primary"
            title="Dismiss this report?"
            description={`The report is closed and the ${what} stays as it is.`}
            confirmLabel="Dismiss report"
            onConfirm={(note) => resolve('DISMISS', note)}
          />
          <NoteConfirm
            label={`Hide ${what}`}
            variant="secondary"
            title={`Hide this ${what}?`}
            description={`Only its author and admins will see it. Every open report about this ${what} is closed. You can unhide it later.`}
            confirmLabel={`Hide ${what}`}
            onConfirm={(note) => resolve('HIDE', note)}
          />
          <NoteConfirm
            label={`Delete ${what}`}
            variant="danger"
            title={`Delete this ${what}?`}
            description={`The ${what} is deleted for good and every open report about it is closed. This can't be undone.`}
            confirmLabel={`Delete ${what}`}
            onConfirm={(note) => resolve('DELETE', note)}
          />
        </>
      )}
      {allowed.unhide && (
        <ConfirmButton
          variant="secondary"
          size="sm"
          tone="primary"
          title={`Unhide this ${what}?`}
          description="It becomes visible to everyone again."
          confirmLabel={`Unhide ${what}`}
          onConfirm={() => setHidden(false)}
        >
          {`Unhide ${what}`}
        </ConfirmButton>
      )}
      {allowed.hide && (
        <ConfirmButton
          variant="secondary"
          size="sm"
          title={`Hide this ${what}?`}
          description="Only its author and admins will see it. You can unhide it later."
          confirmLabel={`Hide ${what}`}
          onConfirm={() => setHidden(true)}
        >
          {`Hide ${what}`}
        </ConfirmButton>
      )}
      {allowed.remove && (
        <ConfirmButton
          size="sm"
          title={`Delete this ${what}?`}
          description={`The ${what} is deleted for good. This can't be undone.`}
          confirmLabel={`Delete ${what}`}
          onConfirm={remove}
        >
          {`Delete ${what}`}
        </ConfirmButton>
      )}
    </div>
  );
}

/** A confirm button whose dialog has an optional note for the audit trail (resolutionNote, at most 500). */
function NoteConfirm({
  label,
  variant,
  tone = 'danger',
  title,
  description,
  confirmLabel,
  onConfirm,
}: {
  label: string;
  variant: 'secondary' | 'danger';
  tone?: 'danger' | 'primary';
  title: string;
  description: string;
  confirmLabel: string;
  onConfirm: (note: string) => Promise<void>;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  return (
    <>
      <Button variant={variant} size="sm" onClick={() => setOpen(true)}>
        {label}
      </Button>
      <ConfirmDialog
        open={open}
        onClose={() => {
          setOpen(false);
          setNote('');
        }}
        tone={tone}
        title={title}
        description={description}
        confirmLabel={confirmLabel}
        onConfirm={() => onConfirm(note)}
      >
        <div className="space-y-1.5">
          <label htmlFor={id} className="block text-sm font-medium">
            Note for the audit log (optional)
          </label>
          <Textarea id={id} rows={2} maxLength={NOTE_MAX} value={note} onChange={(event) => setNote(event.target.value)} />
        </div>
      </ConfirmDialog>
    </>
  );
}
