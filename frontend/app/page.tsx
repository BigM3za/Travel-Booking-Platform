// Owner: Member 1. Home page `/` (GEN-14, GEN-15). Rendering: Static + Client (docs/frontend/rendering.md):
// the page is built once and served from the CDN cache; only the search forms run in the browser (they
// load the airport, country and city lists through apiClient). It reads no cookies and no user data, so
// guests and travellers get the same fast page; the header shows who is logged in.
import type { Metadata } from 'next';
import Link from 'next/link';
import { HomeSearch } from '@/components/home/home-search';
import { PageContainer } from '@/components/layout/page';
import { Card } from '@/components/ui/card';

export const metadata: Metadata = {
  title: { absolute: 'Travel Planning & Booking: flights, hotels and itineraries' },
  description:
    'Search flights and hotels, book with secure payment, plan day-by-day itineraries with a budget, and read travel stories from other travellers.',
  openGraph: {
    title: 'Travel Planning & Booking',
    description: 'Search flights and hotels, plan itineraries and read travel stories.',
    type: 'website',
  },
};

const DISCOVER = [
  {
    href: '/explore',
    title: 'Explore itineraries',
    text: 'Day-by-day trips shared by other travellers, with their activities and budgets.',
  },
  {
    href: '/blog',
    title: 'Travel blog',
    text: 'Stories, tips and photos from travellers, searchable by tag and author.',
  },
  {
    href: '/itineraries/new',
    title: 'Plan your own trip',
    text: 'Build an itinerary, add flights, hotels and activities, and keep an eye on the budget.',
  },
];

export default function HomePage() {
  return (
    <>
      <section className="border-b border-border bg-gradient-to-b from-primary-soft to-background">
        <PageContainer className="pb-10 sm:pb-14">
          <h1 className="max-w-2xl text-3xl font-semibold tracking-tight sm:text-4xl">Plan and book your next trip</h1>
          <p className="mt-3 max-w-2xl text-muted sm:text-lg">
            Search flights and hotels, see every time in the airport&apos;s local time, and pay securely.
          </p>
          <Card className="mt-8 sm:p-6">
            <HomeSearch />
          </Card>
        </PageContainer>
      </section>

      <PageContainer>
        <h2 className="text-xl font-semibold">Get inspired</h2>
        <ul className="mt-4 grid gap-4 sm:grid-cols-3">
          {DISCOVER.map((item) => (
            <li key={item.href}>
              <Link
                href={item.href}
                className="group block h-full rounded-lg border border-border bg-surface p-5 shadow-xs transition-shadow hover:shadow-md focus-visible:outline-2 focus-visible:outline-primary"
              >
                <h3 className="font-semibold text-primary group-hover:underline">{item.title}</h3>
                <p className="mt-1 text-sm text-muted">{item.text}</p>
              </Link>
            </li>
          ))}
        </ul>
      </PageContainer>
    </>
  );
}
