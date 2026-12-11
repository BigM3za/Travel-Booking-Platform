// Owner: Member 1. GEN-16: the 404 page, for unknown URLs and for notFound() called by any page (e.g. a
// flight id that doesn't exist). Static.
import type { Metadata } from 'next';
import Link from 'next/link';
import { PageContainer } from '@/components/layout/page';
import { ButtonLink } from '@/components/ui/button';
import { PUBLIC_NAV } from '@/lib/navigation';

export const metadata: Metadata = {
  title: 'Page not found',
  robots: { index: false },
};

export default function NotFound() {
  return (
    <PageContainer width="narrow" className="py-16 text-center">
      <p className="text-sm font-semibold text-subtle">404</p>
      <h1 className="mt-2 text-2xl font-semibold">Page not found</h1>
      <p className="mt-2 text-muted">The page you are looking for doesn&apos;t exist or is no longer available.</p>
      <ButtonLink href="/" className="mt-6">
        Go to the home page
      </ButtonLink>
      <nav aria-label="Popular pages" className="mt-8">
        <ul className="flex flex-wrap justify-center gap-x-4 gap-y-2 text-sm">
          {PUBLIC_NAV.map((item) => (
            <li key={item.href}>
              <Link href={item.href} className="font-medium text-primary hover:underline">
                {item.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </PageContainer>
  );
}
