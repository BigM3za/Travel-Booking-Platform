'use client';
// Owner: Member 1. Temporary (Phase 1): calls GET /api/countries through the Next.js rewrite.
import { useEffect, useState } from 'react';

type State = { status: 'loading' } | { status: 'ok'; names: string[] } | { status: 'error'; message: string };

export function ProxyCheck() {
  const [state, setState] = useState<State>({ status: 'loading' });

  useEffect(() => {
    fetch('/api/countries?limit=50', { credentials: 'include' })
      .then(async (res) => {
        if (!res.ok) throw new Error(`The backend answered ${res.status}`);
        const body = (await res.json()) as { items: { name: string }[] };
        setState({ status: 'ok', names: body.items.map((c) => c.name) });
      })
      .catch((error: unknown) =>
        setState({ status: 'error', message: error instanceof Error ? error.message : 'The backend is unreachable' }),
      );
  }, []);

  return (
    <section className="mt-8 rounded-lg border border-slate-200 bg-white p-4" aria-live="polite">
      <h2 className="font-medium">Backend connection (GET /api/countries)</h2>
      {state.status === 'loading' && <p className="mt-2 text-slate-500">Checking…</p>}
      {state.status === 'error' && <p className="mt-2 text-red-700">{state.message}. Is the backend running on BACKEND_URL?</p>}
      {state.status === 'ok' && (
        <p className="mt-2 text-green-700" data-testid="proxy-ok">
          Connected: {state.names.length} countries ({state.names.join(', ')}).
        </p>
      )}
    </section>
  );
}
