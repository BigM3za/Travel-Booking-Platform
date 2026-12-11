// Owner: Member 1. Root layout: the header, the page and the footer on every route (GEN-14 to GEN-17).
// It never reads cookies or headers, so every route keeps the rendering strategy chosen in
// docs/frontend/rendering.md (Static, SSR or ISR). The header learns who is logged in on the client
// (AuthProvider); private server pages check it themselves with requireUser() / requireRole().
// Pages render inside <main>: start them with <PageContainer> (components/layout/page.tsx).
import type { Metadata, Viewport } from 'next';
import { SiteFooter } from '@/components/layout/site-footer';
import { SiteHeader } from '@/components/layout/site-header';
import './globals.css';
import { Providers } from './providers';

export const metadata: Metadata = {
  title: {
    default: 'Travel Planning & Booking',
    template: '%s · Travel Planning & Booking',
  },
  description: 'Search and book flights and hotels, plan itineraries and read travel stories.',
};

export const viewport: Viewport = {
  themeColor: '#1d4ed8',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="flex min-h-full flex-col">
        <Providers>
          <a
            href="#main"
            className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-surface focus:px-4 focus:py-2 focus:shadow-lg"
          >
            Skip to content
          </a>
          <SiteHeader />
          <main id="main" className="flex flex-1 flex-col">
            {children}
          </main>
          <SiteFooter />
        </Providers>
      </body>
    </html>
  );
}
