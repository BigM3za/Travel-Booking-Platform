'use client';

import { z } from 'zod';
import { FormError, FormField, SubmitButton, useApiForm } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { apiClient } from '@/lib/api/api-client';
import { useAuth } from '@/lib/auth/auth-provider';
import { useRouter } from 'next/navigation';
import { useToast } from '@/components/ui/toast';

const schema = z
  .object({
    currentPassword: z.string().min(1, 'Enter your current password'),
    newPassword: z
      .string()
      .regex(/^(?=.*[a-zA-Z])(?=.*\d).{8,}$/, 'Use at least 8 characters with a letter and a number')
      .refine((value) => new TextEncoder().encode(value).length <= 72, 'Use at most 72 UTF-8 bytes'),
  })
  .refine((values) => values.currentPassword !== values.newPassword, {
    path: ['newPassword'],
    message: 'Choose a different password',
  });

export function PasswordForm() {
  const router = useRouter();
  const { refresh } = useAuth();
  const toast = useToast();
  const form = useApiForm({
    schema,
    defaultValues: { currentPassword: '', newPassword: '' },
    onSubmit: async (body) => {
      await apiClient.patch('/auth/change-password', { body, auth: 'probe' });
      await refresh();
      toast.success('Password changed. Log in with your new password.');
      router.replace('/login');
      router.refresh();
    },
  });
  const { errors } = form.formState;
  return (
    <form onSubmit={form.submit} noValidate className="space-y-5">
      <FormError form={form} />
      <FormField label="Current password" required error={errors.currentPassword?.message}>
        <Input {...form.register('currentPassword')} type="password" autoComplete="current-password" />
      </FormField>
      <FormField
        label="New password"
        required
        hint="Use at least 8 characters, including a letter and a number."
        error={errors.newPassword?.message}
      >
        <Input {...form.register('newPassword')} type="password" autoComplete="new-password" />
      </FormField>
      <SubmitButton form={form}>Change password</SubmitButton>
    </form>
  );
}
