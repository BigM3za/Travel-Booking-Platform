// Owner: Member 4. FLT-29: the seats left per cabin and the bookings table of one flight. Server components.
import { Badge } from '@/components/ui/badge';
import { Card, CardTitle } from '@/components/ui/card';
import { cabinLabel, seatsLeftLabel, toModeratorRows, type ModeratorBookingItem, type ModeratorBookingsPage } from './moderator-bookings-utils';

/** Shown for every flight, also one without bookings. */
export function SeatsRemaining({ cabins }: { cabins: ModeratorBookingsPage['seatsRemaining'] }) {
  return (
    <Card>
      <CardTitle>Seats remaining per cabin</CardTitle>
      {cabins.length === 0 ? (
        <p className="mt-2 text-sm text-muted">This flight has no cabins yet.</p>
      ) : (
        <dl className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {cabins.map((cabin) => (
            <div key={cabin.cabinClass} className="rounded-md border border-border px-3 py-2">
              <dt className="text-sm text-muted">{cabinLabel(cabin.cabinClass)}</dt>
              <dd className="font-semibold tabular-nums">{seatsLeftLabel(cabin.seatsRemaining)}</dd>
            </div>
          ))}
        </dl>
      )}
      <p className="mt-3 text-xs text-subtle">Seats that are neither booked nor held by a traveller who is paying.</p>
    </Card>
  );
}

const HEAD = 'px-4 py-3 text-left font-medium whitespace-nowrap';
const CELL = 'px-4 py-3 align-top';

/** On a phone the table scrolls sideways inside its own box, so the page itself never does. */
export function ModeratorBookingsTable({ items }: { items: ModeratorBookingItem[] }) {
  return (
    <div
      role="region"
      aria-label="Bookings table"
      tabIndex={0}
      className="overflow-x-auto rounded-lg border border-border bg-surface focus-visible:outline-2 focus-visible:outline-primary"
    >
      <table className="w-full min-w-[40rem] text-sm">
        <caption className="sr-only">Bookings for this flight</caption>
        <thead className="border-b border-border text-muted">
          <tr>
            <th scope="col" className={HEAD}>Reference</th>
            <th scope="col" className={HEAD}>Passengers</th>
            <th scope="col" className={HEAD}>Cabin</th>
            <th scope="col" className={HEAD}>Seats</th>
            <th scope="col" className={HEAD}>Status</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {toModeratorRows(items).map((row) => (
            <tr key={row.key}>
              <th scope="row" className={`${CELL} text-left font-mono font-medium whitespace-nowrap`}>{row.reference}</th>
              <td className={CELL}>
                <ul className="space-y-1">
                  {row.passengers.map((passenger, index) => (
                    <li key={index}>
                      {passenger.name} <span className="text-muted">({passenger.type})</span>
                    </li>
                  ))}
                </ul>
              </td>
              <td className={`${CELL} whitespace-nowrap`}>{row.cabin}</td>
              <td className={`${CELL} tabular-nums`}>{row.seats}</td>
              <td className={CELL}>
                <Badge tone={row.status.tone}>{row.status.label}</Badge>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
