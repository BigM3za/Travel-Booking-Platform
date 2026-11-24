// Owner: Member 1. The frame of every page (GEN-17), so all pages have the same width, spacing and title
// style. The root layout already renders <main>; a page starts with <PageContainer>. Server-compatible.
//
//   export default async function Page() {
//     return (
//       <PageContainer>
//         <PageHeader title="My flight bookings" description="Upcoming, past and cancelled trips."
//                     actions={<ButtonLink href="/flights">Book a flight</ButtonLink>} />
//         ...
//       </PageContainer>
//     );
//   }
import type { ReactNode } from 'react';
import { cx } from '@/components/ui/cx';

const WIDTHS = {
  narrow: 'max-w-xl', // forms: login, change password
  default: 'max-w-6xl', // lists, dashboards
  prose: 'max-w-3xl', // reading: blog posts
};

export function PageContainer({
  width = 'default',
  className,
  children,
}: {
  width?: keyof typeof WIDTHS;
  className?: string;
  children: ReactNode;
}) {
  return <div className={cx('mx-auto w-full px-4 py-8 sm:py-10', WIDTHS[width], className)}>{children}</div>;
}

export function PageHeader({
  title,
  description,
  actions,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  /** Buttons on the right (below the title on phones). */
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cx('mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between', className)}>
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{title}</h1>
        {description && <p className="mt-1 text-muted">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap gap-2">{actions}</div>}
    </div>
  );
}
