import { PasswordForm } from '@/components/accounts/password-form';
import { PageContainer, PageHeader } from '@/components/layout/page';
import { Card } from '@/components/ui/card';
import { requireUser } from '@/lib/auth/current-user';

export default async function PasswordPage() {
  const account = await requireUser();
  return (
    <PageContainer width="narrow">
      <PageHeader
        title="Change password"
        description={
          account.mustChangePassword
            ? 'Replace your temporary password before continuing.'
            : 'Changing your password signs you out on all devices.'
        }
      />
      <Card>
        <PasswordForm />
      </Card>
    </PageContainer>
  );
}
