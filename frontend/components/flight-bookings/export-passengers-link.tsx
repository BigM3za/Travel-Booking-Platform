'use client';
// Owner: Member 4. FLT-29: download the flight's passenger list as CSV. A plain <a>, not next/link, which would
// prefetch the API route. The access cookie lasts 15 minutes and /api requests are not refreshed by proxy.ts, so
// a click refreshes the session first (like the e-ticket button) and then opens the URL; the backend sends the
// file as an attachment, so the page stays open.
import Link from 'next/link';
import { useState, type MouseEvent } from 'react';
import { Alert } from '@/components/ui/alert';
import { buttonClasses } from '@/components/ui/button';
import { refreshSession } from '@/lib/api/api-client';
import { loginUrl } from '@/lib/auth/routes';

export function ExportPassengersLink({ href, returnTo }: { href: string; returnTo: string }) {
  const [pending, setPending] = useState(false);
  const [expired, setExpired] = useState(false);

  async function download(event: MouseEvent<HTMLAnchorElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setExpired(false);
    const ok = await refreshSession();
    setPending(false);
    if (ok) window.location.assign(href);
    else setExpired(true);
  }

  return (
    <div className="space-y-2">
      <a
        href={href}
        download
        onClick={(event) => void download(event)}
        aria-disabled={pending || undefined}
        className={buttonClasses({ variant: 'secondary' })}
      >
        {pending ? 'Preparing…' : 'Export passengers (CSV)'}
      </a>
      {expired && (
        <Alert tone="warning">
          Your session has ended.{' '}
          <Link className="font-medium underline" href={loginUrl(returnTo)}>
            Sign in again
          </Link>{' '}
          to export the passenger list.
        </Alert>
      )}
    </div>
  );
}
