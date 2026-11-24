'use client';
// Owner: Member 1. Forms with React Hook Form + Zod, showing the backend's field errors next to the right
// fields (GEN-02). The browser checks are a convenience only: the backend checks everything again (GEN-13).
//
//   const schema = z.object({ name: z.string().min(1, 'Enter your name'), phone: z.string() });
//
//   function ProfileForm({ account }: { account: Account }) {
//     const toast = useToast();
//     const form = useApiForm({
//       schema,
//       defaultValues: { name: account.name, phone: account.phone ?? '' },   // EVERY field needs a default
//       onSubmit: async (values) => {
//         await apiClient.patch('/accounts/me', { body: values });             // a thrown ApiError is mapped
//         toast.success('Profile saved');
//       },
//     });
//     const { errors } = form.formState;
//     return (
//       <form onSubmit={form.submit} noValidate className="space-y-4">
//         <FormError form={form} />
//         <FormField label="Name" error={errorAt(errors, 'name')} required>
//           <Input {...form.register('name')} autoComplete="name" />
//         </FormField>
//         <SubmitButton form={form}>Save</SubmitButton>
//       </form>
//     );
//   }
//
// - A backend error whose path matches a field (`passengers.0.fullName`) is shown under that field, and the
//   first one gets the focus. Anything else is shown by <FormError> at the top: no error is ever hidden.
// - Pickers and other controlled inputs: <Controller name="from" control={form.control}
//   render={({ field }) => <AirportPicker {...field} />} />
import { zodResolver } from '@hookform/resolvers/zod';
import { cloneElement, useId, type BaseSyntheticEvent, type ReactElement, type ReactNode } from 'react';
import {
  get,
  useForm,
  type DefaultValues,
  type FieldErrors,
  type FieldValues,
  type Mode,
  type Path,
  type Resolver,
  type UseFormReturn,
} from 'react-hook-form';
import type { z } from 'zod';
import { planApiErrors } from '@/lib/forms/api-errors';
import { Alert } from './alert';
import { Button, type ButtonProps } from './button';
import { cx } from './cx';

/** The name RHF uses for form-level errors (shown by <FormError>). */
export const ROOT_ERROR = 'root.server';

/**
 * Shows a thrown error on the form: field errors under their fields, the rest at the top (GEN-02).
 * useApiForm() calls it for you; call it yourself only when you submit outside useApiForm.
 */
export function applyApiErrors<T extends FieldValues>(
  error: unknown,
  form: Pick<UseFormReturn<T>, 'setError' | 'getValues'>,
  fieldMap?: Record<string, Path<T>>,
): void {
  const plan = planApiErrors(error, form.getValues(), fieldMap);
  plan.fields.forEach(({ name, message }, index) => {
    form.setError(name as Path<T>, { type: 'server', message }, { shouldFocus: index === 0 });
  });
  if (plan.root) form.setError(ROOT_ERROR as Path<T>, { type: 'server', message: plan.root });
}

export interface UseApiFormOptions<TSchema extends z.ZodType<FieldValues, FieldValues>> {
  schema: TSchema;
  /** A default for EVERY field (use '' or undefined): backend errors are matched against these names. */
  defaultValues: DefaultValues<z.input<TSchema>>;
  /** Runs with the parsed values. Throw (or let apiClient throw) to show the error on the form. */
  onSubmit: (values: z.output<TSchema>) => unknown;
  /** Backend field path -> form field name, when they differ. */
  fieldMap?: Record<string, Path<z.input<TSchema>>>;
  /** When fields are validated in the browser. Default 'onTouched'. */
  mode?: Mode;
}

export type ApiForm<TSchema extends z.ZodType<FieldValues, FieldValues>> = UseFormReturn<
  z.input<TSchema>,
  unknown,
  z.output<TSchema>
> & {
  /** Pass to <form onSubmit={form.submit}>. */
  submit: (event?: BaseSyntheticEvent) => Promise<void>;
};

/** React Hook Form + Zod, with backend errors mapped onto the form (GEN-02). */
export function useApiForm<TSchema extends z.ZodType<FieldValues, FieldValues>>({
  schema,
  defaultValues,
  onSubmit,
  fieldMap,
  mode = 'onTouched',
}: UseApiFormOptions<TSchema>): ApiForm<TSchema> {
  const form = useForm<z.input<TSchema>, unknown, z.output<TSchema>>({
    resolver: zodResolver(schema) as Resolver<z.input<TSchema>, unknown, z.output<TSchema>>,
    defaultValues,
    mode,
  });

  const submit = form.handleSubmit(async (values) => {
    try {
      await onSubmit(values);
    } catch (error) {
      applyApiErrors(error, form, fieldMap);
    }
  });

  return { ...form, submit };
}

/** The message of the error at a (dotted) field path, for <FormField error={...}>. */
export function errorAt(errors: FieldErrors, name: string): string | undefined {
  const error = get(errors, name) as { message?: unknown } | undefined;
  return typeof error?.message === 'string' ? error.message : undefined;
}

type ControlProps = { id?: string; 'aria-invalid'?: boolean | 'true' | 'false'; 'aria-describedby'?: string; required?: boolean };

/**
 * A label, one control, a hint and the field's error. It gives the control its id, aria-invalid and
 * aria-describedby, so screen readers read the error with the field.
 */
export function FormField({
  label,
  error,
  hint,
  required = false,
  className,
  children,
}: {
  label: ReactNode;
  error?: string;
  hint?: ReactNode;
  required?: boolean;
  className?: string;
  children: ReactElement<ControlProps>;
}) {
  const autoId = useId();
  const id = children.props.id ?? autoId;
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [children.props['aria-describedby'], hint ? hintId : null, error ? errorId : null].filter(Boolean).join(' ');

  return (
    <div className={cx('space-y-1.5', className)}>
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
        {required && (
          <span className="text-danger" aria-hidden="true">
            {' '}
            *
          </span>
        )}
      </label>
      {cloneElement(children, {
        id,
        'aria-invalid': error ? true : children.props['aria-invalid'],
        'aria-describedby': describedBy || undefined,
        required: children.props.required ?? (required || undefined),
      })}
      {hint && (
        <p id={hintId} className="text-xs text-subtle">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

/** The form-level error (from the backend or a failed request). Put it at the top of the form. */
export function FormError<T extends FieldValues>({ form, className }: { form: Pick<UseFormReturn<T>, 'formState'>; className?: string }) {
  const message = errorAt(form.formState.errors, ROOT_ERROR);
  if (!message) return null;
  return (
    <Alert tone="danger" className={className}>
      {message}
    </Alert>
  );
}

/** type="submit", disabled with a spinner while the form is submitting. */
export function SubmitButton<T extends FieldValues>({
  form,
  children,
  ...props
}: Omit<ButtonProps, 'type' | 'form'> & { form: Pick<UseFormReturn<T>, 'formState'> }) {
  return (
    <Button type="submit" loading={form.formState.isSubmitting} {...props}>
      {children}
    </Button>
  );
}
