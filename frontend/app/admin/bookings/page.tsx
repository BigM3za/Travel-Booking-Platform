import { AdminList, humanize } from '@/components/accounts/admin/list';
import { LocalTime, Money } from '@/components/ui/format';

type Booking = {
  id: string;
  type: 'flight' | 'hotel';
  reference?: string;
  status: string;
  user: { id: string; name?: string; email?: string };
  providers: { id: string; name: string }[];
  startAt?: string;
  endAt?: string;
  amount: number;
  currency: string;
};

export default async function BookingsPage({ searchParams }: PageProps<'/admin/bookings'>) {
  return (
    <AdminList<Booking>
      title="Bookings"
      pathname="/admin/bookings"
      endpoint="/admin/bookings"
      params={await searchParams}
      filters={[
        { name: 'type', label: 'Booking type', options: ['flight', 'hotel'] },
        {
          name: 'status',
          label: 'Status',
          options: ['PENDING_PAYMENT', 'CONFIRMED', 'COMPLETED', 'EXPIRED', 'CANCELLED'],
        },
        { name: 'from', label: 'Travel starts from (UTC)', type: 'date' },
        { name: 'to', label: 'Through (UTC)', type: 'date' },
      ]}
      render={(b) => (
        <>
          <h2 className="font-semibold">
            {humanize(b.type)} · {b.reference ?? b.id}
          </h2>
          <p>
            {b.user.name ?? b.user.id} {b.user.email && <span>({b.user.email})</span>}
          </p>
          <p>{b.providers.map(({ name }) => name).join(', ')}</p>
          <p className="text-sm text-muted">
            <LocalTime value={b.startAt} /> – <LocalTime value={b.endAt} />
          </p>
          <p>
            {humanize(b.status)} · <Money amount={b.amount} currency={b.currency} />
          </p>
        </>
      )}
    />
  );
}
