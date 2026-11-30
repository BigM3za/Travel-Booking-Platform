'use client';
// Owner: Member 4. FLT-26, GEN-03: cancel a confirmed booking after seeing the refund.
//   1. "Cancel booking" asks POST /api/flight-bookings/:id/cancel { confirm: false } for the refund quote.
//   2. The confirmation dialog shows it; confirming sends { confirm: true } with the exact previewed amount and
//      percent (confirmCancellation in booking-details-utils.ts).
//   3. 409 REFUND_QUOTE_CHANGED: the quote is fetched again and shown, and the dialog stays open with the
//      backend's message, so the user must confirm the new amount (A-423). Other errors stay in the dialog.
//   4. On success the server page is refreshed and shows the cancelled booking and its refund.
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { apiClient } from '@/lib/api/api-client';
import { errorMessage } from '@/lib/api/errors';
import {
  PREVIEW_CANCEL_BODY,
  confirmCancellation,
  quoteFromPreview,
  quoteText,
  type CancelPost,
  type CancelPreviewResponse,
  type CancelQuote,
} from './booking-details-utils';

export function CancelBooking({ bookingId }: { bookingId: string }) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [quote, setQuote] = useState<CancelQuote | null>(null);
  const [loadingQuote, setLoadingQuote] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const post: CancelPost = (body) =>
    apiClient.post<CancelPreviewResponse>(`/flight-bookings/${encodeURIComponent(bookingId)}/cancel`, { body });

  async function openWithQuote() {
    setLoadingQuote(true);
    setPreviewError(null);
    try {
      setQuote(quoteFromPreview(await post(PREVIEW_CANCEL_BODY)));
      setOpen(true);
    } catch (error) {
      setPreviewError(errorMessage(error));
    } finally {
      setLoadingQuote(false);
    }
  }

  async function confirm() {
    // Never report success without a quote: throwing keeps the dialog open with an error.
    if (!quote) throw new Error('The refund quote is missing. Close this dialog and try again.');
    const result = await confirmCancellation(post, quote);
    if (!result.ok) {
      if (result.newQuote) setQuote(result.newQuote);
      throw result.error; // the dialog stays open and shows the backend's message
    }
    startTransition(() => router.refresh());
  }

  return (
    <div className="space-y-2">
      <Button variant="danger" onClick={() => void openWithQuote()} loading={loadingQuote} fullWidth>
        Cancel booking
      </Button>
      {previewError && <Alert tone="danger">{previewError}</Alert>}
      <ConfirmDialog
        open={open}
        onClose={() => setOpen(false)}
        title="Cancel this booking?"
        description={quote ? quoteText(quote) : undefined}
        confirmLabel="Cancel booking"
        cancelLabel="Keep booking"
        tone="danger"
        onConfirm={confirm}
        successMessage="Booking cancelled"
      >
        <p className="text-sm text-muted">The seats go back on sale. This cannot be undone.</p>
      </ConfirmDialog>
    </div>
  );
}
