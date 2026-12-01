'use client';
// Owner: Member 8. The error boundary content shared by the blog and moderation routes (GEN-16): the page's
// title, the error's message and "Try again" (re-renders the route segment).
import { useEffect } from 'react';
import { PageContainer, PageHeader } from '@/components/layout/page';
import { ErrorState } from '@/components/ui/error-state';

export function RouteError({
  title,
  error,
  reset,
  width,
}: {
  title: string;
  error: Error & { digest?: string };
  reset: () => void;
  width?: 'narrow' | 'default' | 'prose';
}) {
  useEffect(() => {
    console.error(title, error);
  }, [title, error]);

  return (
    <PageContainer width={width}>
      <PageHeader title={title} />
      <ErrorState error={error} onRetry={reset} />
    </PageContainer>
  );
}
