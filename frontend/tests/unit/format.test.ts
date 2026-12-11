// GEN-06: money and local-time formatting.
import { expect, test } from '@playwright/test';
import { PLATFORM_CURRENCY } from '../../lib/config/currency';
import {
  addDays,
  formatDateOnly,
  formatDuration,
  formatInZone,
  isYmd,
  todayIn,
  zoneAbbreviation,
} from '../../lib/format/datetime';
import { formatMoney } from '../../lib/format/money';

test('shows an instant in the airport zone, not the machine zone', () => {
  // Dubai is UTC+4 all year.
  expect(formatInZone('2030-06-10T05:00:00.000Z', 'Asia/Dubai')).toBe('Mon, 10 Jun 2030, 09:00');
  expect(formatInZone('2030-06-10T05:00:00.000Z', 'Asia/Dubai', 'time')).toBe('09:00');
  expect(formatInZone('2030-06-10T05:00:00.000Z', 'UTC', 'date')).toBe('Mon, 10 Jun 2030');
  // Crossing midnight changes the local date.
  expect(formatInZone('2030-06-10T22:30:00.000Z', 'Asia/Dubai', 'date')).toBe('Tue, 11 Jun 2030');
});

test('falls back safely on bad input', () => {
  expect(formatInZone(null)).toBe('—');
  expect(formatInZone('not a date')).toBe('—');
  expect(formatInZone('2030-06-10T05:00:00.000Z', 'Not/AZone', 'time')).toBe('05:00');
});

test('gives the zone abbreviation at that instant', () => {
  expect(zoneAbbreviation('2030-06-10T05:00:00.000Z', 'UTC')).toBe('UTC');
  expect(zoneAbbreviation('2030-06-10T05:00:00.000Z', 'Asia/Dubai')).toMatch(/GST|GMT\+4/);
  // London is on summer time in June and on GMT in January.
  expect(zoneAbbreviation('2030-06-10T05:00:00.000Z', 'Europe/London')).toBe('BST');
  expect(zoneAbbreviation('2030-01-10T05:00:00.000Z', 'Europe/London')).toBe('GMT');
});

test('calendar dates never shift with the zone', () => {
  expect(formatDateOnly('2030-06-10')).toBe('Mon, 10 Jun 2030');
  expect(formatDateOnly('2030-06-10T00:00:00.000Z')).toBe('Mon, 10 Jun 2030');
  expect(formatDateOnly('2030-02-30')).toBe('—');
  expect(isYmd('2030-02-28')).toBe(true);
  expect(isYmd('2030-2-28')).toBe(false);
  expect(addDays('2030-02-28', 1)).toBe('2030-03-01');
  expect(addDays('2030-01-01', -1)).toBe('2029-12-31');
});

test("today's date depends on the zone", () => {
  const now = new Date('2030-06-10T22:30:00.000Z');
  expect(todayIn('UTC', now)).toBe('2030-06-10');
  expect(todayIn('Asia/Dubai', now)).toBe('2030-06-11');
});

test('formats durations', () => {
  expect(formatDuration(245)).toBe('4h 05m');
  expect(formatDuration(50)).toBe('50m');
  expect(formatDuration(-1)).toBe('—');
});

test('formats money in the currency the backend sent', () => {
  expect(formatMoney(520, 'USD')).toBe('$520.00');
  expect(formatMoney(1250.5, 'eur')).toBe('€1,250.50');
  expect(formatMoney(1250, 'EGP')).toMatch(/EGP\s?1,250\.00/);
  expect(formatMoney(10, 'XXXX')).toBe('10.00 XXXX');
  expect(formatMoney(undefined)).toBe('—');
  expect(formatMoney(Number.NaN)).toBe('—');
});

test('formats platform prices in EGP by default (PAY-04, A-67)', () => {
  expect(PLATFORM_CURRENCY).toBe('EGP');
  expect(formatMoney(900)).toMatch(/EGP\s?900\.00/);
  expect(formatMoney(500, '')).toMatch(/EGP\s?500\.00/);
});
