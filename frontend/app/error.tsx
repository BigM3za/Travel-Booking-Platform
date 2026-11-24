'use client';
// Owner: Member 1. GEN-16: the error page for any route that throws while rendering (inside the header and
// footer). In production, errors thrown by server code arrive here with a generic message (Next.js hides
// server details); pages that expect an API error should catch it and show <ErrorState error={error} />
// themselves, so the user sees the backend's own message. See docs/frontend/conventions.md.
import { useEffect } from 'react';
import { PageContainer } from '@/components/layout/page';
import { ErrorState } from '@/components/ui/error-state';
import { isApiError } from '@/lib/api/errors';

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  const digest = error instanceof Error && 'digest' in error ? String((error as Error & { digest?: string }).digest) : null;

  return (
    <PageContainer width="narrow" className="py-16">
      <ErrorState
        title="This page couldn't be loaded"
        error={error}
        message={isApiError(error) ? undefined : 'Something went wrong while loading this page. Please try again.'}
        onRetry={retry}
      />
      {digest && <p className="mt-3 text-center text-xs text-subtle">Reference: {digest}</p>}
    </PageContainer>
  );
}
