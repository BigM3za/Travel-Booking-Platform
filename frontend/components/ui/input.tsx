// Owner: Member 1. Form controls (GEN-17). They accept every native prop, including `ref`, so React Hook
// Form's register() works directly: <Input {...register('email')} />. Put them inside <FormField> to get the
// label, the hint and the field error (GEN-02); FormField sets id, aria-invalid and aria-describedby.
// An invalid control (aria-invalid) gets a red border.
import type { ComponentProps, ReactNode } from 'react';
import { cx } from './cx';

export const CONTROL_CLASSES =
  'block w-full rounded-md border border-border-strong bg-surface px-3 py-2 text-base text-foreground shadow-xs ' +
  'placeholder:text-subtle focus:border-primary focus:outline-2 focus:outline-offset-0 focus:outline-primary/30 ' +
  'disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-subtle ' +
  'aria-[invalid=true]:border-danger aria-[invalid=true]:focus:outline-danger/30 sm:text-sm';

export function Input({ className, ...props }: ComponentProps<'input'>) {
  return <input className={cx(CONTROL_CLASSES, 'min-h-11', className)} {...props} />;
}

export function Select({ className, ...props }: ComponentProps<'select'>) {
  return <select className={cx(CONTROL_CLASSES, 'min-h-11 pr-8', className)} {...props} />;
}

export function Textarea({ className, rows = 4, ...props }: ComponentProps<'textarea'>) {
  return <textarea rows={rows} className={cx(CONTROL_CLASSES, className)} {...props} />;
}

/** A checkbox with its label to the right (e.g. terms consent). */
export function Checkbox({ label, className, ...props }: Omit<ComponentProps<'input'>, 'type'> & { label: ReactNode }) {
  return (
    <label className={cx('flex items-start gap-2 text-sm', className)}>
      <input
        type="checkbox"
        className="mt-0.5 size-4 shrink-0 rounded border-border-strong accent-primary aria-[invalid=true]:outline aria-[invalid=true]:outline-danger"
        {...props}
      />
      <span>{label}</span>
    </label>
  );
}
