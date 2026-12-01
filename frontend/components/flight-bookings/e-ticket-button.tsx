'use client';
// Owner: Member 4. FLT-23: download the e-ticket PDF. The access cookie lasts 15 minutes and /api requests are
// not refreshed by proxy.ts, so the session is refreshed first (Member 1's refreshSession) and then the browser
// opens the PDF URL, which downloads it (Content-Disposition: attachment) without leaving the page.
import Link from 'next/link';
import { useState } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { refreshSession } from '@/lib/api/api-client';
import { loginUrl } from '@/lib/auth/routes';

export function ETicketButton({ href, returnTo }: { href: string; returnTo: string }) {
  const [pending, setPending] = useState(false);
  const [expired, setExpired] = useState(false);

  async function download() {
    setPending(true);
    setExpired(false);
    const ok = await refreshSession();
    setPending(false);
    if (!ok) {
      setExpired(true);
      return;
    }
    window.location.assign(href);
  }

  return (
    <div className="space-y-2">
      <Button variant="secondary" onClick={() => void download()} loading={pending} fullWidth>
        Download e-ticket
      </Button>
      {expired && (
        <Alert tone="warning">
          Your session has ended.{' '}
          <Link className="font-medium underline" href={loginUrl(returnTo)}>
            Sign in again
          </Link>{' '}
          to download your e-ticket.
        </Alert>
      )}
    </div>
  );
}
