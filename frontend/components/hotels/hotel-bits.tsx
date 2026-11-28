// Owner: Member 5. Small display pieces shared by the hotel pages and HotelResults. Server-compatible.
import { cx } from '@/components/ui/cx';

/** A hotel's star class (1-5) as stars, read out as "4-star hotel". */
export function Stars({ count, className }: { count: number; className?: string }) {
  const n = Math.max(0, Math.min(5, Math.round(count)));
  return (
    <span role="img" aria-label={`${n}-star hotel`} className={cx('text-amber-500', className)}>
      {'★'.repeat(n)}
      <span className="text-slate-300">{'★'.repeat(5 - n)}</span>
    </span>
  );
}

/** HTL-24: "4.5 (12 reviews)", or "No ratings yet" while unrated. */
export function RatingSummary({
  ratingAvg,
  ratingCount,
  className,
}: {
  ratingAvg: number | null;
  ratingCount: number;
  className?: string;
}) {
  if (ratingAvg === null || ratingCount === 0) {
    return <span className={cx('text-sm text-muted', className)}>No ratings yet</span>;
  }
  return (
    <span className={cx('inline-flex items-center gap-1.5 text-sm', className)}>
      <span className="rounded-md bg-primary px-1.5 py-0.5 font-semibold text-white tabular-nums">{ratingAvg.toFixed(1)}</span>
      <span className="text-muted">
        {ratingCount} {ratingCount === 1 ? 'review' : 'reviews'}
      </span>
    </span>
  );
}

/** A hotel photo from /uploads (same origin), or a neutral placeholder when there is none. */
export function HotelPhoto({ url, alt, className }: { url: string | null | undefined; alt: string; className?: string }) {
  if (!url) {
    return (
      <div className={cx('flex items-center justify-center bg-slate-100 text-sm text-subtle', className)} aria-hidden="true">
        No photo
      </div>
    );
  }
  // Uploaded photos come through the /uploads rewrite as they are (JPG/PNG up to 5 MB, GEN-08), so a plain
  // <img> with lazy loading is enough; next/image would need the backend's host configured for optimisation.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt={alt} loading="lazy" className={cx('object-cover', className)} />;
}
