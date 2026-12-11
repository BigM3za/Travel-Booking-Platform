import Link from 'next/link';
import { ProfileForm } from '@/components/accounts/profile-form';
import { PageContainer, PageHeader } from '@/components/layout/page';
import { Card } from '@/components/ui/card';
import { requireUser } from '@/lib/auth/current-user';

export default async function ProfilePage() {
  const account = await requireUser();
  return (
    <PageContainer width="narrow">
      <PageHeader title="My profile" description={account.email} />
      <Card>
        <ProfileForm account={account} />
      </Card>
      <Link className="mt-6 inline-block text-primary underline" href="/account/password">
        Change password
      </Link>
    </PageContainer>
  );
}
