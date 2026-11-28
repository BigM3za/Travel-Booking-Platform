'use client';

import { useRouter } from 'next/navigation';
import { Controller } from 'react-hook-form';
import { z } from 'zod';
import { ConfirmButton } from '@/components/ui/confirm-dialog';
import { FormError, FormField, SubmitButton, useApiForm } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { CurrencyPicker } from '@/components/ui/pickers';
import { useToast } from '@/components/ui/toast';
import { apiClient } from '@/lib/api/api-client';
import type { Account } from '@/lib/api/types';
import { useAuth } from '@/lib/auth/auth-provider';

const phone = /^\+[1-9]\d{6,14}$/;

export function ProfileForm({ account }: { account: Account }) {
  const toast = useToast();
  const router = useRouter();
  const { refresh } = useAuth();
  const form = useApiForm({
    schema: z.object({
      name: z.string().trim().min(1, 'Enter your name').max(100),
      phone: z
        .string()
        .trim()
        .refine(
          (value) => (!account.phone && !value) || phone.test(value),
          'Use an international number, for example +201001234567',
        ),
      preferredCurrency: z.string().length(3, 'Choose a currency'),
    }),
    defaultValues: {
      name: account.name,
      phone: account.phone ?? '',
      preferredCurrency: account.preferredCurrency,
    },
    onSubmit: async (values) => {
      await apiClient.patch('/users/me', { body: { ...values, phone: values.phone || undefined } });
      await refresh();
      router.refresh();
      toast.success('Profile saved');
    },
  });
  const { errors } = form.formState;
  return (
    <>
      <form onSubmit={form.submit} noValidate className="space-y-5">
        <FormError form={form} />
        <FormField label="Full name" required error={errors.name?.message}>
          <Input {...form.register('name')} autoComplete="name" maxLength={100} />
        </FormField>
        <FormField label="Phone" hint="Include the country code." error={errors.phone?.message}>
          <Input {...form.register('phone')} type="tel" autoComplete="tel" />
        </FormField>
        <Controller
          control={form.control}
          name="preferredCurrency"
          render={({ field }) => (
            <FormField label="Preferred currency" required error={errors.preferredCurrency?.message}>
              <CurrencyPicker {...field} />
            </FormField>
          )}
        />
        <SubmitButton form={form}>Save profile</SubmitButton>
      </form>
      {account.role === 'USER' && (
        <div className="mt-6 border-t border-border pt-6">
          <ConfirmButton
            title="Deactivate your account?"
            description="You will be signed out and will lose access to your account. Upcoming bookings can prevent deactivation."
            confirmLabel="Deactivate account"
            onConfirm={async () => {
              await apiClient.delete('/users/me', { body: { confirm: true } });
              window.location.replace('/login');
            }}
          >
            Deactivate account
          </ConfirmButton>
        </div>
      )}
    </>
  );
}
