import Link from 'next/link';
import { PageContainer, PageHeader } from '@/components/layout/page';
import { mainNav } from '@/lib/navigation';
import { requireRole } from '@/lib/auth/current-user';

export default async function AdminHome() {
  await requireRole('ADMIN');
  return (
    <PageContainer>
      <PageHeader title="Administration" />
      <nav aria-label="Administration screens" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {mainNav('ADMIN')
          .filter(({ href }) => href !== '/admin')
          .map(({ href, label }) => (
            <Link
              key={href}
              href={href}
              className="rounded-lg border border-border bg-surface p-5 font-medium text-primary hover:underline"
            >
              {label}
            </Link>
          ))}
      </nav>
    </PageContainer>
  );
}
