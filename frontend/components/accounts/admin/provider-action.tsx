'use client';

import { useRouter } from 'next/navigation';
import { ConfirmButton } from '@/components/ui/confirm-dialog';
import { apiClient } from '@/lib/api/api-client';
import type { ProviderKind, Provider } from './providers';

export function ProviderAction({ kind, provider }: { kind: ProviderKind; provider: Provider }) {
  const router = useRouter();
  const action = provider.isActive ? 'Deactivate' : 'Reactivate';
  return (
    <ConfirmButton
      title={`${action} ${provider.name}?`}
      confirmLabel={action}
      description={
        provider.isActive
          ? 'New bookings will be blocked. Existing confirmed bookings remain valid.'
          : 'Travellers will be able to book this provider again.'
      }
      tone={provider.isActive ? 'danger' : 'primary'}
      variant="secondary"
      successMessage={provider.isActive ? 'Provider deactivated' : 'Provider reactivated'}
      onConfirm={async () => {
        await apiClient.patch(`/admin/providers/${kind}/${provider.id}/${action.toLowerCase()}`);
        router.refresh();
      }}
    >
      {action}
    </ConfirmButton>
  );
}
