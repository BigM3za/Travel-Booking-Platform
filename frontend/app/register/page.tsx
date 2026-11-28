import { Suspense } from 'react';
import { PageContainer, PageHeader } from '@/components/layout/page';
import { Card } from '@/components/ui/card';
import { RegisterForm } from '@/components/accounts/register-form';

export const metadata = {
  title: 'Create an account',
  description: 'Register as a traveller to plan trips and manage your bookings.',
};

export default function Page() {
  return (
    <PageContainer width="narrow">
      <PageHeader title="Create an account" />
      <Card>
        <Suspense fallback={<p role="status">Loading form…</p>}>
          <RegisterForm />
        </Suspense>
      </Card>
    </PageContainer>
  );
}
