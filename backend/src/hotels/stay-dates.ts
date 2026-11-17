// Owner: Member 5. Calendar-date helpers for rooms (A-02, docs/contracts/room-availability.md §1).
// A date range is half-open [start, end): the nights from start up to the night before end, like a stay.
// Dates are UTC midnight; "YYYY-MM-DD" in the API.
import { BadRequestException } from '@nestjs/common';

export const DAY_MS = 86_400_000;

/** Strict "YYYY-MM-DD" to UTC midnight; 400 INVALID_DATE for impossible dates like 2026-02-30. */
export function parseDateOnly(value: string, field: string): Date {
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    Number.isNaN(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== value
  ) {
    throw new BadRequestException({
      code: 'INVALID_DATE',
      message: `${field} is not a valid calendar date`,
      details: [{ field, messages: ['must be a real date in YYYY-MM-DD format'] }],
    });
  }
  return parsed;
}

/** Parses both ends and checks end > start. Returns the number of nights too. */
export function parseRange(
  start: string,
  end: string,
  fields: [string, string] = ['startDate', 'endDate'],
): { start: Date; end: Date; nights: number } {
  const s = parseDateOnly(start, fields[0]);
  const e = parseDateOnly(end, fields[1]);
  if (e <= s) {
    throw new BadRequestException({
      code: 'INVALID_DATE_RANGE',
      message: `${fields[1]} must be after ${fields[0]}`,
      details: [{ field: fields[1], messages: [`must be after ${fields[0]}`] }],
    });
  }
  return { start: s, end: e, nights: Math.round((e.getTime() - s.getTime()) / DAY_MS) };
}

/** Every night in [start, end). */
export function eachNight(start: Date, end: Date): Date[] {
  const nights: Date[] = [];
  for (let t = start.getTime(); t < end.getTime(); t += DAY_MS) nights.push(new Date(t));
  return nights;
}

export interface DateRange {
  startDate: Date;
  endDate: Date;
}

/** True if two half-open ranges share at least one night. Touching ranges ([a,b) and [b,c)) don't overlap. */
export function overlaps(a: DateRange, b: DateRange): boolean {
  return a.startDate < b.endDate && b.startDate < a.endDate;
}

/** True if every night of [start, end) is inside one of the ranges. Ranges must already be merged (A-502). */
export function coveredBy(ranges: DateRange[], start: Date, end: Date): boolean {
  return ranges.some((r) => r.startDate <= start && r.endDate >= end);
}

/**
 * A-502: sorts ranges and merges touching ones ([a,b) + [b,c) = [a,c)), so a stay that crosses from one range into
 * the next is still covered by a single range. That matches Member 6's hold check (one range covers the whole stay).
 * The merged range keeps the id of the earlier one. Ranges must not overlap (checked before).
 */
export function mergeTouching<T extends DateRange>(ranges: T[]): T[] {
  const sorted = [...ranges].sort((a, b) => a.startDate.getTime() - b.startDate.getTime());
  const merged: T[] = [];
  for (const r of sorted) {
    const last = merged[merged.length - 1];
    if (last && last.endDate.getTime() === r.startDate.getTime()) {
      merged[merged.length - 1] = { ...last, endDate: r.endDate };
    } else {
      merged.push({ ...r });
    }
  }
  return merged;
}
