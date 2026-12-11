import { Suspense } from 'react';
import { PageContainer, PageHeader } from '@/components/layout/page';
import { Card } from '@/components/ui/card';
import { LoginForm } from '@/components/accounts/login-form';

export const metadata = {
  title: 'Log in',
  description: 'Sign in to manage your account and access your travel plans.',
};

export default function Page() {
  return (
    <PageContainer width="narrow">
      <PageHeader title="Log in" />
      <Card>
        <Suspense fallback={<p role="status">Loading form…</p>}>
          <LoginForm />
        </Suspense>
      </Card>
    </PageContainer>
  );
}
