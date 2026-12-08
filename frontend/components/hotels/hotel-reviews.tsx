// Owner: Member 5. HTL-24: the hotel's average rating, number of ratings and reviews, newest first, a page at a
// time (GEN-05). Server-compatible. A review a moderator hid is only returned to its author (and staff), so it is
// marked here instead of looking like a normal review. Each review has Member 8's Report button (GEN-09): only
// travellers see it, and not on their own review.
import { ReportButton } from '@/components/moderation/report-button';
import { Badge } from '@/components/ui/badge';
import { DateOnly } from '@/components/ui/format';
import { Pagination } from '@/components/ui/pagination';
import { EmptyState } from '@/components/ui/states';
import type { SearchParams } from '@/lib/api/pagination';
import { RatingSummary } from './hotel-bits';
import type { HotelReviewsPage } from './types';

function RatingStars({ rating }: { rating: number }) {
  return (
    <span role="img" aria-label={`Rated ${rating} out of 5`} className="text-amber-500">
      {'★'.repeat(rating)}
      <span className="text-slate-300">{'★'.repeat(5 - rating)}</span>
    </span>
  );
}

export function HotelReviews({
  data,
  pathname,
  searchParams,
}: {
  data: HotelReviewsPage;
  pathname: string;
  searchParams: SearchParams;
}) {
  return (
    <div className="space-y-4">
      <RatingSummary ratingAvg={data.ratingAvg} ratingCount={data.ratingCount} />
      {data.total === 0 ? (
        <EmptyState title="No reviews yet" description="Guests can review a hotel after a completed stay." />
      ) : (
        <>
          <ul className="space-y-3">
            {data.items.map((review) => (
              <li key={review.id} className="rounded-lg border border-border bg-surface p-4">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <RatingStars rating={review.rating} />
                  <span className="font-medium">{review.authorName}</span>
                  <DateOnly value={review.createdAt} className="text-sm text-muted" />
                  {review.isHidden && <Badge tone="warning">Hidden by a moderator</Badge>}
                  <ReportButton targetType="REVIEW" targetId={review.id} ownerId={review.userId} className="ml-auto" />
                </div>
                {review.text ? (
                  <p className="mt-2 whitespace-pre-line break-words text-sm">{review.text}</p>
                ) : (
                  <p className="mt-2 text-sm text-subtle">Rating only, no written review.</p>
                )}
              </li>
            ))}
          </ul>
          <Pagination
            page={data.page}
            totalPages={data.totalPages}
            pathname={pathname}
            searchParams={searchParams}
            label="Review pages"
          />
        </>
      )}
    </div>
  );
}
