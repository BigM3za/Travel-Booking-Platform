// Owner: Member 1. Where requireRole() sends a logged-in user whose role may not open a page.
// Static page; the link to the user's own home is a small client part.
import type { Metadata } from 'next';
import { PageContainer } from '@/components/layout/page';
import { ForbiddenActions } from './forbidden-actions';

export const metadata: Metadata = {
  title: 'No access',
  robots: { index: false },
};

export default function ForbiddenPage() {
  return (
    <PageContainer width="narrow" className="py-16 text-center">
      <p className="text-sm font-semibold text-subtle">403</p>
      <h1 className="mt-2 text-2xl font-semibold">You don&apos;t have access to this page</h1>
      <p className="mt-2 text-muted">This page belongs to another type of account.</p>
      <ForbiddenActions />
    </PageContainer>
  );
}
