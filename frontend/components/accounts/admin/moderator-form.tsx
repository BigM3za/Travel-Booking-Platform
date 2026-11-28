'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { FormError, FormField, SubmitButton, useApiForm } from '@/components/ui/form';
import { Input, Select } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { apiClient } from '@/lib/api/api-client';
import { errorMessage } from '@/lib/api/errors';
import type { Paginated } from '@/lib/api/types';
import type { ProviderKind, Provider } from './providers';
import { temporaryPassword } from './validation';

const schema = z.object({
  name: z.string().trim().min(1, 'Enter a name').max(100),
  email: z.string().trim().max(254).pipe(z.email('Enter a valid email address')),
  providerId: z.string().min(1, 'Choose a provider'),
  temporaryPassword,
});

export function ModeratorForm({ kind, firstPage }: { kind: ProviderKind; firstPage: Paginated<Provider> }) {
  const router = useRouter();
  const toast = useToast();
  const [providers, setProviders] = useState(firstPage);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  async function more() {
    setLoading(true);
    setError('');
    try {
      const next = await apiClient.get<Paginated<Provider>>(`/${kind}s`, {
        query: { page: providers.page + 1, limit: firstPage.limit },
      });
      setProviders({ ...next, items: [...providers.items, ...next.items] });
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setLoading(false);
    }
  }
  const form = useApiForm({
    schema,
    defaultValues: { name: '', email: '', providerId: '', temporaryPassword: '' },
    fieldMap: {
      'moderatorAssignment.providerId': 'providerId',
      'moderatorAssignment.providerType': 'providerId',
    },
    onSubmit: async ({ providerId, ...values }) => {
      const providerType = kind === 'hotel' ? 'HOTEL' : 'AIRLINE';
      await apiClient.post('/admin/moderators', {
        body: {
          ...values,
          role: `${providerType}_MODERATOR`,
          moderatorAssignment: { providerType, providerId },
        },
      });
      toast.success('Moderator account created');
      router.push(`/admin/accounts?search=${encodeURIComponent(values.email)}`);
      router.refresh();
    },
  });
  const { errors } = form.formState;
  return (
    <form onSubmit={form.submit} noValidate className="space-y-4">
      <FormError form={form} />
      <FormField
        label={kind === 'hotel' ? 'Assigned hotel' : 'Assigned airline'}
        required
        error={errors.providerId?.message}
      >
        <Select {...form.register('providerId')}>
          <option value="">Choose a provider</option>
          {providers.items.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
              {p.isActive ? '' : ' (inactive)'}
            </option>
          ))}
        </Select>
      </FormField>
      {providers.page < providers.totalPages && (
        <Button type="button" variant="secondary" loading={loading} onClick={more}>
          Load more providers
        </Button>
      )}
      {error && (
        <p role="alert" className="text-danger">
          {error}
        </p>
      )}
      <FormField label="Full name" required error={errors.name?.message}>
        <Input {...form.register('name')} autoComplete="off" />
      </FormField>
      <FormField label="Email" required error={errors.email?.message}>
        <Input {...form.register('email')} type="email" autoComplete="off" />
      </FormField>
      <FormField
        label="Temporary password"
        hint="The moderator must change this on first login."
        required
        error={errors.temporaryPassword?.message}
      >
        <Input {...form.register('temporaryPassword')} type="password" autoComplete="new-password" />
      </FormField>
      <SubmitButton form={form}>Create moderator</SubmitButton>
    </form>
  );
}
