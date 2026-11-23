// Owner: Member 1. Temporary home page (Phase 1 of the foundation): proves that the browser reaches the
// backend through Next.js on the same origin (/api is forwarded by next.config.ts). Phase 3 replaces it
// with the real home page (GEN-14, GEN-15).
import { ProxyCheck } from './proxy-check';

export default function HomePage() {
  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-12">
      <h1 className="text-3xl font-semibold">Travel Planning &amp; Booking</h1>
      <p className="mt-2 text-slate-600">The Milestone 2 frontend is being set up.</p>
      <ProxyCheck />
    </main>
  );
}
