'use client';
// Owner: Member 6. HTL-21, GEN-03, A-600: cancel a Confirmed reservation as a whole after seeing the refund.
//   1. "Cancel reservation" asks POST /api/hotel-bookings/:id/cancel { confirm: false } for the refund quote
//      (hotel-local days before check-in, the tier's percent, on the full total).
//   2. The confirmation dialog shows it; confirming sends { confirm: true } with the exact quoted amount and percent.
//   3. 409 REFUND_QUOTE_CHANGED (the day changed while the dialog was open): the quote is fetched again and the
//      dialog stays open with the backend's message, so the traveller confirms the new amount. Other errors stay
//      in the dialog too.
//   4. On success the server page is refreshed and shows the cancellation and the refund status (PAY-03).
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { apiClient } from '@/lib/api/api-client';
import { errorMessage, isApiError } from '@/lib/api/errors';
import { PREVIEW_CANCEL_BODY, confirmCancelBody, quoteFromPreview, quoteText, type CancelQuote, type HotelCancelResponse } from './reservation-utils';

export function CancelReservation({ bookingId }: { bookingId: string }) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [quote, setQuote] = useState<CancelQuote | null>(null);
  const [loadingQuote, setLoadingQuote] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const post = (body: object) => apiClient.post<HotelCancelResponse>(`/hotel-bookings/${bookingId}/cancel`, { body });

  async function openWithQuote() {
    setLoadingQuote(true);
    setPreviewError(null);
    try {
      setQuote(quoteFromPreview(await post(PREVIEW_CANCEL_BODY)));
      setOpen(true);
    } catch (error) {
      setPreviewError(errorMessage(error)); // e.g. on or after check-in day: the backend's own words
    } finally {
      setLoadingQuote(false);
    }
  }

  async function confirm() {
    if (!quote) throw new Error('The refund quote is missing. Close this dialog and try again.');
    try {
      await post(confirmCancelBody(quote));
    } catch (error) {
      if (isApiError(error) && error.code === 'REFUND_QUOTE_CHANGED') {
        try {
          setQuote(quoteFromPreview(await post(PREVIEW_CANCEL_BODY)));
        } catch {
          // keep the old quote; the error below still tells the traveller to try again
        }
      }
      throw error; // the dialog stays open and shows the backend's message
    }
    startTransition(() => router.refresh());
  }

  return (
    <div className="space-y-2">
      <Button variant="danger" onClick={() => void openWithQuote()} loading={loadingQuote} fullWidth>
        Cancel reservation
      </Button>
      {previewError && <Alert tone="danger">{previewError}</Alert>}
      <ConfirmDialog
        open={open}
        onClose={() => setOpen(false)}
        title="Cancel this reservation?"
        description={quote ? quoteText(quote) : undefined}
        confirmLabel="Cancel reservation"
        cancelLabel="Keep reservation"
        tone="danger"
        onConfirm={confirm}
        successMessage="Reservation cancelled"
      >
        <p className="text-sm text-muted">All rooms of this reservation are cancelled together and released. This cannot be undone.</p>
      </ConfirmDialog>
    </div>
  );
}
