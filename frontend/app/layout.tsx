// Owner: Member 1. Root layout. It never reads cookies or headers, so every route keeps the rendering
// strategy chosen in docs/frontend/rendering.md (Static, SSR or ISR).
import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: {
    default: 'Travel Planning & Booking',
    template: '%s · Travel Planning & Booking',
  },
  description: 'Search and book flights and hotels, plan itineraries and read travel stories.',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
