// Owner: Member 4. GEN-06: a flight time in its airport's local time. Server-compatible (no client JS).
import { LocalTime } from '@/components/ui/format';
import { airportTimeDisplay } from './booking-list-utils';

export function AirportTime({
  at,
  local,
  airport,
  zones,
}: {
  /** The UTC instant. */
  at: string;
  /** The backend's local wall-clock string for that airport ("YYYY-MM-DDTHH:mm"), used when the zone is unknown. */
  local: string | null;
  /** IATA code, e.g. "CAI". */
  airport: string;
  zones: Map<string, string>;
}) {
  const display = airportTimeDisplay(at, local, airport, zones);
  if (display.kind === 'zone') return <LocalTime value={display.at} timeZone={display.timeZone} />;
  if (display.kind === 'local') {
    return (
      <span className="tabular-nums">
        {display.text} <span className="text-subtle">{display.label}</span>
      </span>
    );
  }
  return <LocalTime value={display.at} timeZone="UTC" />;
}
