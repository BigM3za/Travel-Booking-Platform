// Owner: Member 3. Pure helpers for the flight pages (FLT-11, FLT-17, GEN-06). No React, so they are unit-tested in
// tests/unit/flights-search-params.test.ts.

/** The backend's cabin classes (CabinClass enum). */
export const CABIN_CLASSES = ['ECONOMY', 'PREMIUM_ECONOMY', 'BUSINESS', 'FIRST'] as const;
export type CabinClassName = (typeof CABIN_CLASSES)[number];

/** PREMIUM_ECONOMY -> "Premium economy". */
export function cabinLabel(value: string): string {
  const text = value.replaceAll('_', ' ').toLowerCase();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** 245 -> "4h 5m". The backend sends the duration in minutes (UTC difference). */
export function formatMinutes(total: number): string {
  if (!Number.isFinite(total) || total < 0) return '-';
  const hours = Math.floor(total / 60);
  const minutes = Math.round(total % 60);
  if (hours === 0) return `${minutes}m`;
  return minutes === 0 ? `${hours}h` : `${hours}h ${minutes}m`;
}

/** "2 adults · 1 child · 1 infant". */
export function partyText(party: { adults: number; children: number; infants: number }): string {
  const parts = [`${party.adults} ${party.adults === 1 ? 'adult' : 'adults'}`];
  if (party.children > 0) parts.push(`${party.children} ${party.children === 1 ? 'child' : 'children'}`);
  if (party.infants > 0) parts.push(`${party.infants} ${party.infants === 1 ? 'infant' : 'infants'}`);
  return parts.join(' · ');
}

export function baggageText(baggage: { freeBags: number; maxBagKg: number }): string {
  if (baggage.freeBags <= 0) return 'No free bags';
  return `${baggage.freeBags} free ${baggage.freeBags === 1 ? 'bag' : 'bags'}, up to ${baggage.maxBagKg} kg each`;
}

/** FLT-09: the airline's refund tiers as sentences, most generous first (the highest threshold that applies wins). */
export function describeRefundTiers(tiers: { daysBefore: number; refundPercent: number }[]): string[] {
  if (tiers.length === 0) return ['No refund if you cancel.'];
  const lines = [...tiers]
    .sort((a, b) => b.daysBefore - a.daysBefore)
    .map(({ daysBefore, refundPercent }) => {
      const when =
        daysBefore === 0
          ? 'Up to departure'
          : `${daysBefore} ${daysBefore === 1 ? 'day' : 'days'} or more before departure`;
      return `${when}: ${refundPercent}% refund`;
    });
  const lowest = Math.min(...tiers.map((t) => t.daysBefore));
  if (lowest > 0) lines.push(`Less than ${lowest} ${lowest === 1 ? 'day' : 'days'} before departure: no refund`);
  return lines;
}
