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
import type { Account, Paginated } from '@/lib/api/types';
import { useAuth } from '@/lib/auth/auth-provider';
import { revalidatePagesThatAreGone } from '@/lib/cache/revalidate-gone';

const phone = /^\+[1-9]\d{6,14}$/;

/**
 * ACC-12, A-69: the ids of the traveller's public itineraries and published posts, read while still signed in.
 * After deactivation their cached public pages (ISR) are refreshed at once. Best effort: if this fails, the pages
 * still disappear at their next 60-second refresh.
 */
async function myPublicPageIds(): Promise<{ itineraryIds: string[]; postIds: string[] }> {
  async function allIds<T extends { id: string }>(path: string, query: Record<string, string>, keep: (item: T) => boolean) {
    const ids: string[] = [];
    for (let page = 1; page <= 10; page++) {
      const result = await apiClient.get<Paginated<T>>(path, { query: { ...query, page: String(page), limit: '50' } });
      ids.push(...result.items.filter(keep).map((item) => item.id));
      if (page >= result.totalPages) break;
    }
    return ids;
  }
  const [itineraryIds, postIds] = await Promise.all([
    allIds<{ id: string; visibility: string }>('/itineraries', {}, (item) => item.visibility === 'PUBLIC'),
    allIds<{ id: string }>('/posts/mine', { status: 'PUBLISHED' }, () => true),
  ]);
  return { itineraryIds, postIds };
}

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
          (value) => !value || phone.test(value),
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
      await apiClient.patch('/users/me', { body: { ...values, phone: values.phone || null } });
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
              const pages = await myPublicPageIds().catch(() => ({ itineraryIds: [], postIds: [] }));
              await apiClient.delete('/users/me', { body: { confirm: true } });
              await revalidatePagesThatAreGone({ ...pages, authorId: account.id }).catch(() => 0);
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
