'use client';
// Owner: Member 1. GEN-01: mark one notification as read, then re-render the server page and tell the header
// bell to reload its count. Not destructive, so no confirmation (GEN-03 is for delete and cancel).
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { apiClient } from '@/lib/api/api-client';
import { errorMessage } from '@/lib/api/errors';
import { NOTIFICATIONS_CHANGED_EVENT } from './notification-link';

export function MarkReadButton({ id, title }: { id: string; title: string }) {
  const router = useRouter();
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const [refreshing, startTransition] = useTransition();

  async function markRead() {
    setSaving(true);
    try {
      await apiClient.patch(`/notifications/${encodeURIComponent(id)}/read`);
      window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED_EVENT));
      startTransition(() => router.refresh()); // the list and unread count come from the server again
    } catch (error) {
      toast.error(errorMessage(error)); // never swallow the backend's message
    } finally {
      setSaving(false);
    }
  }

  return (
    <Button variant="secondary" size="sm" loading={saving || refreshing} onClick={markRead} aria-label={`Mark "${title}" as read`}>
      Mark as read
    </Button>
  );
}
