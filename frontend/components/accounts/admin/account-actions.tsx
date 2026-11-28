'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { ConfirmButton } from '@/components/ui/confirm-dialog';
import { FormError, FormField, SubmitButton, useApiForm } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import { useToast } from '@/components/ui/toast';
import { apiClient } from '@/lib/api/api-client';
import type { Account } from '@/lib/api/types';
import { temporaryPassword } from './validation';

const resetSchema = z.object({ temporaryPassword });

export function AccountActions({ account }: { account: Pick<Account, 'id' | 'name' | 'email' | 'status'> }) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const active = account.status === 'ACTIVE';
  const action = active ? 'Suspend' : 'Reactivate';
  const form = useApiForm({
    schema: resetSchema,
    defaultValues: { temporaryPassword: '' },
    onSubmit: async (body) => {
      await apiClient.post(`/admin/users/${account.id}/reset-password`, { body });
      setOpen(false);
      form.reset();
      toast.success('Temporary password set');
    },
  });
  function close() {
    if (!form.formState.isSubmitting) {
      setOpen(false);
      form.reset();
    }
  }
  return (
    <div className="flex flex-wrap gap-2">
      <ConfirmButton
        title={`${action} ${account.name}?`}
        description={
          active
            ? 'This account will be signed out. Existing confirmed bookings remain valid.'
            : 'This person will be able to log in again.'
        }
        confirmLabel={action}
        tone={active ? 'danger' : 'primary'}
        variant="secondary"
        size="sm"
        successMessage={active ? 'Account suspended' : 'Account reactivated'}
        onConfirm={async () => {
          await apiClient.patch(`/admin/accounts/${account.id}/${active ? 'suspend' : 'reactivate'}`);
          router.refresh();
        }}
      >
        {action}
      </ConfirmButton>
      <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>
        Reset password
      </Button>
      <Modal
        open={open}
        onClose={close}
        title={`Reset password for ${account.email}?`}
        description="This ends their current sessions and requires a password change at next login."
      >
        <form onSubmit={form.submit} noValidate className="space-y-4">
          <FormError form={form} />
          <FormField
            label="Temporary password"
            required
            error={form.formState.errors.temporaryPassword?.message}
          >
            <Input {...form.register('temporaryPassword')} type="password" autoComplete="new-password" />
          </FormField>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="secondary" onClick={close}>
              Go back
            </Button>
            <SubmitButton form={form} variant="danger">
              Confirm reset
            </SubmitButton>
          </div>
        </form>
      </Modal>
    </div>
  );
}
