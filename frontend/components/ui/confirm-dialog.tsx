'use client';
// Owner: Member 1. GEN-03: every delete or cancel asks for confirmation first.
//
// The simple way, a button that asks before it acts:
//   <ConfirmButton
//     title="Cancel this booking?"
//     description="You will get a refund of $120.00 under the airline's policy."
//     confirmLabel="Cancel booking"
//     successMessage="Booking cancelled"
//     onConfirm={async () => { await apiClient.post(`/flight-bookings/${id}/cancel`); router.refresh(); }}
//   >
//     Cancel booking
//   </ConfirmButton>
//
// While onConfirm runs the dialog shows a spinner and can't be closed. If it throws, the error message is
// shown inside the dialog (it never disappears silently) and the user can retry or close.
// <ConfirmDialog> is the same dialog with `open` controlled by you.
import { useState, type ReactNode } from 'react';
import { errorMessage } from '@/lib/api/errors';
import { Alert } from './alert';
import { Button, type ButtonSize, type ButtonVariant } from './button';
import { Modal } from './modal';
import { useToast } from './toast';

export interface ConfirmOptions {
  title: ReactNode;
  description?: ReactNode;
  /** The confirm button's text: say what happens ("Delete room"), not "OK". */
  confirmLabel?: string;
  /** The button that closes the dialog without acting. Default "Go back" (not "Cancel", which is confusing
   *  next to "Cancel booking"). */
  cancelLabel?: string;
  /** danger (red) for destructive actions, primary otherwise. */
  tone?: 'danger' | 'primary';
  /** The action. Throw to keep the dialog open and show the error. */
  onConfirm: () => unknown;
  /** A toast shown after onConfirm succeeds. */
  successMessage?: string;
  /** Extra content inside the dialog (e.g. a reason field). */
  children?: ReactNode;
}

export function ConfirmDialog({
  open,
  onClose,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Go back',
  tone = 'danger',
  onConfirm,
  successMessage,
  children,
}: ConfirmOptions & { open: boolean; onClose: () => void }) {
  const toast = useToast();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function close() {
    if (pending) return;
    setError(null);
    onClose();
  }

  async function confirm() {
    setPending(true);
    setError(null);
    try {
      await onConfirm();
      setPending(false);
      onClose();
      if (successMessage) toast.success(successMessage);
    } catch (caught) {
      setPending(false);
      setError(errorMessage(caught));
    }
  }

  return (
    <Modal
      open={open}
      onClose={close}
      title={title}
      description={description}
      size="sm"
      hideCloseButton={pending}
      footer={
        <>
          <Button variant="secondary" onClick={close} disabled={pending}>
            {cancelLabel}
          </Button>
          <Button variant={tone === 'danger' ? 'danger' : 'primary'} onClick={confirm} loading={pending}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      {(children || error) && (
        <div className="space-y-3">
          {children}
          {error && <Alert tone="danger">{error}</Alert>}
        </div>
      )}
    </Modal>
  );
}

export function ConfirmButton({
  children,
  variant = 'danger',
  size = 'md',
  disabled,
  className,
  ...options
}: ConfirmOptions & {
  /** The text of the button that opens the dialog. */
  children: ReactNode;
  variant?: ButtonVariant;
  size?: ButtonSize;
  disabled?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant={variant} size={size} disabled={disabled} className={className} onClick={() => setOpen(true)}>
        {children}
      </Button>
      <ConfirmDialog {...options} open={open} onClose={() => setOpen(false)} />
    </>
  );
}
