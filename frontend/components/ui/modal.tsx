'use client';
// Owner: Member 1. A modal dialog built on the native <dialog> element: focus is trapped inside it, Escape
// closes it and the page behind is inert. No library needed.
//
//   const [open, setOpen] = useState(false);
//   <Modal open={open} onClose={() => setOpen(false)} title="Add a room" footer={<Button ...>Save</Button>}>
//     ...form...
//   </Modal>
//
// For "Are you sure?" questions use <ConfirmDialog> / <ConfirmButton> (GEN-03).
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { cx } from './cx';

export interface ModalProps {
  open: boolean;
  /** Called on Escape, on a click outside the dialog and on the close button. */
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  /** Buttons at the bottom, right-aligned (stacked on phones). */
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg';
  /** Hides the × button (e.g. while a request is running). */
  hideCloseButton?: boolean;
}

const SIZES = { sm: 'max-w-sm', md: 'max-w-lg', lg: 'max-w-2xl' };

export function Modal({ open, onClose, title, description, children, footer, size = 'md', hideCloseButton = false }: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      // Escape: let React's `open` prop decide instead of closing the dialog behind its back.
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      // A click on the backdrop targets the <dialog> itself (the content fills it).
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className={cx(
        'm-auto max-h-[90vh] w-[calc(100%-2rem)] overflow-y-auto rounded-lg bg-surface p-0 text-foreground shadow-xl',
        SIZES[size],
      )}
    >
      <div className="p-5 sm:p-6">
        <div className="flex items-start justify-between gap-4">
          <h2 id={titleId} className="text-lg font-semibold">
            {title}
          </h2>
          {!hideCloseButton && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="-m-2 flex size-10 shrink-0 items-center justify-center rounded-md text-subtle hover:bg-slate-100 hover:text-foreground"
            >
              <span aria-hidden="true" className="text-xl leading-none">
                ×
              </span>
            </button>
          )}
        </div>
        {description && (
          <div id={descriptionId} className="mt-2 text-sm text-muted">
            {description}
          </div>
        )}
        {children && <div className="mt-4">{children}</div>}
        {footer && <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">{footer}</div>}
      </div>
    </dialog>
  );
}
