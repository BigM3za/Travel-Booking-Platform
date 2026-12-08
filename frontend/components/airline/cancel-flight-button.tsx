'use client';
// Owner: Member 3. FLT-06, GEN-03: cancel a flight, always after a confirmation. The backend expires unpaid bookings,
// refunds confirmed ones in full and notifies the passengers; if it refuses (not Scheduled, not your airline), the
// dialog stays open and shows the error.
import { useRouter } from 'next/navigation';
import { ConfirmButton } from '@/components/ui/confirm-dialog';
import { useToast } from '@/components/ui/toast';
import { apiClient } from '@/lib/api/api-client';
import { describeCancelResult, type CancelFlightResult } from './flight-form-utils';

export function CancelFlightButton({ flightId, flightNumber }: { flightId: string; flightNumber: string }) {
  const router = useRouter();
  const toast = useToast();
  return (
    <ConfirmButton
      title={`Cancel flight ${flightNumber}?`}
      description="This cannot be undone. Unpaid bookings expire and release their seats. Confirmed bookings are cancelled with a full refund, and every passenger is notified."
      confirmLabel="Cancel flight"
      tone="danger"
      onConfirm={async () => {
        const result = await apiClient.post<CancelFlightResult>(`/flights/${flightId}/cancel`);
        toast.success(describeCancelResult(result));
        router.refresh();
      }}
    >
      Cancel this flight
    </ConfirmButton>
  );
}
