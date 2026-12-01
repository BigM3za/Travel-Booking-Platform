'use client';
// Owner: Member 8. GEN-09: the reusable "Report" button for posts, comments, reviews and itineraries
// (shared piece: Members 5 and 7 put it on reviews and public itineraries).
//
//   import { ReportButton } from '@/components/moderation/report-button';
//   <ReportButton targetType="REVIEW" targetId={review.id} ownerId={review.userId} />
//   <ReportButton targetType="ITINERARY" targetId={itinerary.id} ownerId={itinerary.ownerId} size="md" />
//
// - Guests who click it go to /login?returnTo=<this page> (reporting needs a login, GEN-09).
// - Only travellers (role USER) can report (backend @Roles(USER)); for other roles, and on the user's own
//   content (pass ownerId), the button is not shown. The backend checks all of this again (GEN-13).
// - The reason is required, 1 to 500 characters. A second report of the same item is refused by the backend
//   (409 ALREADY_REPORTED): its message is shown and the button then reads "Reported".
import { useState } from 'react';
import { z } from 'zod';
import { Button, type ButtonSize, type ButtonVariant } from '@/components/ui/button';
import { FormError, FormField, SubmitButton, errorAt, useApiForm } from '@/components/ui/form';
import { Textarea } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import { useToast } from '@/components/ui/toast';
import { apiClient } from '@/lib/api/api-client';
import { isApiError } from '@/lib/api/errors';
import { useAuth } from '@/lib/auth/auth-provider';
import { loginUrl } from '@/lib/auth/routes';
import { CONTENT_LABEL, type ContentType, type Report } from './moderation-utils';

/** backend REPORT_REASON_MAX. */
export const REPORT_REASON_MAX = 500;

const schema = z.object({
  reason: z
    .string()
    .trim()
    .min(1, 'Tell us why you are reporting this')
    .max(REPORT_REASON_MAX, `Use at most ${REPORT_REASON_MAX} characters`),
});

export interface ReportButtonProps {
  targetType: ContentType;
  targetId: string;
  /** The content's author or owner: the button is hidden on the user's own content. */
  ownerId?: string | null;
  /** Default "Report". */
  label?: string;
  size?: ButtonSize;
  variant?: ButtonVariant;
  className?: string;
  /** Called after the report is saved. */
  onReported?: (report: Report) => void;
}

export function ReportButton({
  targetType,
  targetId,
  ownerId,
  label = 'Report',
  size = 'sm',
  variant = 'ghost',
  className,
  onReported,
}: ReportButtonProps) {
  const { status, user } = useAuth();
  const [open, setOpen] = useState(false);
  const [reported, setReported] = useState(false);

  // Staff can't report (they moderate in /admin/reports), and nobody reports their own content.
  if (status === 'authenticated' && (user?.role !== 'USER' || (ownerId && user.id === ownerId))) return null;

  function start() {
    if (status !== 'authenticated') {
      window.location.assign(loginUrl(`${window.location.pathname}${window.location.search}`));
      return;
    }
    setOpen(true);
  }

  const what = CONTENT_LABEL[targetType].toLowerCase();

  return (
    <>
      <Button
        variant={variant}
        size={size}
        className={className}
        onClick={start}
        disabled={reported || status === 'loading'}
        aria-label={reported ? `You reported this ${what}` : label === 'Report' ? `Report this ${what}` : undefined}
      >
        {reported ? 'Reported' : label}
      </Button>
      {open && (
        <ReportDialog
          targetType={targetType}
          targetId={targetId}
          onClose={() => setOpen(false)}
          onDone={(report) => {
            setReported(true);
            setOpen(false);
            if (report) onReported?.(report);
          }}
        />
      )}
    </>
  );
}

function ReportDialog({
  targetType,
  targetId,
  onClose,
  onDone,
}: {
  targetType: ContentType;
  targetId: string;
  onClose: () => void;
  /** report is undefined when the backend says it was already reported. */
  onDone: (report?: Report) => void;
}) {
  const toast = useToast();
  const what = CONTENT_LABEL[targetType].toLowerCase();
  const form = useApiForm({
    schema,
    defaultValues: { reason: '' },
    onSubmit: async ({ reason }) => {
      try {
        const report = await apiClient.post<Report>('/reports', { body: { targetType, targetId, reason } });
        toast.success('Thanks. An admin will review your report.');
        onDone(report);
      } catch (error) {
        if (isApiError(error) && error.code === 'ALREADY_REPORTED') {
          toast.info(error.message);
          onDone();
          return;
        }
        throw error; // shown on the form (GEN-02)
      }
    },
  });
  const { errors, isSubmitting } = form.formState;
  const length = form.watch('reason').length;

  return (
    <Modal
      open
      onClose={() => !isSubmitting && onClose()}
      hideCloseButton={isSubmitting}
      title={`Report this ${what}`}
      description="Reports are private: only admins see them. Tell them what is wrong."
    >
      <form onSubmit={form.submit} noValidate className="space-y-4">
        <FormError form={form} />
        <FormField label="Reason" error={errorAt(errors, 'reason')} hint={`${length}/${REPORT_REASON_MAX} characters`} required>
          <Textarea {...form.register('reason')} rows={4} maxLength={REPORT_REASON_MAX} autoFocus />
        </FormField>
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>
            Go back
          </Button>
          <SubmitButton form={form} variant="danger">
            Send report
          </SubmitButton>
        </div>
      </form>
    </Modal>
  );
}
