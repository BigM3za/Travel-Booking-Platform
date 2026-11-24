'use client';
// Owner: Member 1. GEN-16: the last-resort error page, used only when the root layout itself fails. It
// replaces the whole document, so it has its own <html> and <body> and imports the global styles.
import './globals.css';

export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="en">
      <body className="flex min-h-screen items-center justify-center px-4">
        <title>Something went wrong · Travel Planning &amp; Booking</title>
        <div role="alert" className="max-w-md text-center">
          <h1 className="text-2xl font-semibold">Something went wrong</h1>
          <p className="mt-2 text-muted">The site couldn&apos;t be loaded. Please try again in a moment.</p>
          <div className="mt-6 flex justify-center gap-2">
            <button
              type="button"
              onClick={() => retry()}
              className="min-h-11 rounded-md bg-primary px-4 text-sm font-medium text-white hover:bg-primary-hover"
            >
              Try again
            </button>
            {/* A full page load: the app's router may be the part that failed. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/" className="flex min-h-11 items-center rounded-md border border-border-strong px-4 text-sm font-medium">
              Home page
            </a>
          </div>
        </div>
      </body>
    </html>
  );
}
