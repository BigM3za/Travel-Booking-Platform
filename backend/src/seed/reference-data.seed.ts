// Owner: Member 1. GEN-12, FLT-02, A-01, A-02, A-07, A-43.
// The official reference datasets (Mock Data.xlsx, exported verbatim to data/reference-data.json by
// docs/requirements/scripts/parse_excel.py), seeded with their ORIGINAL identifiers as _id.
// The only additions are the IANA time zones the dataset lacks (confirmed 2026-10-30) and the
// supported-currency list derived from the countries.
import { Connection } from 'mongoose';
import { getModel } from '../database/schema-registry';
import referenceData from './data/reference-data.json';

/** A-01 (confirmed): IANA time zone of each official airport. */
export const AIRPORT_TIMEZONES: Readonly<Record<string, string>> = {
  CAI: 'Africa/Cairo',
  DXB: 'Asia/Dubai',
  LHR: 'Europe/London',
  JFK: 'America/New_York',
  CDG: 'Europe/Paris',
  HND: 'Asia/Tokyo',
  RUH: 'Asia/Riyadh',
};

/** A-02 (confirmed): the same zone for each official city. */
export const CITY_TIMEZONES: Readonly<Record<string, string>> = {
  cairo: 'Africa/Cairo',
  dubai: 'Asia/Dubai',
  london: 'Europe/London',
  new_york: 'America/New_York',
  paris: 'Europe/Paris',
  tokyo: 'Asia/Tokyo',
  riyadh: 'Asia/Riyadh',
};

function zoneOf(map: Readonly<Record<string, string>>, id: string, what: string): string {
  const zone = map[id];
  if (!zone) throw new Error(`No IANA time zone configured for ${what} "${id}" (see A-01/A-02).`);
  return zone;
}

/** The documents to store, in schema shape. Pure: no database access. */
export function buildReferenceData() {
  const countries = referenceData.countries.map((c) => ({
    _id: c.code,
    code: c.code,
    name: c.name,
    currency: c.currency,
  }));
  const cities = referenceData.cities.map((c) => ({
    _id: c.city_id,
    cityId: c.city_id,
    name: c.name,
    countryCode: c.country_code,
    timezone: zoneOf(CITY_TIMEZONES, c.city_id, 'city'),
  }));
  const airports = referenceData.airports.map((a) => ({
    _id: a.iata_code,
    iataCode: a.iata_code,
    name: a.name,
    cityId: a.city_id,
    countryCode: a.country_code,
    timezone: zoneOf(AIRPORT_TIMEZONES, a.iata_code, 'airport'),
  }));
  const attractions = referenceData.attractions.map((a) => ({
    _id: a.attraction_id,
    attractionId: a.attraction_id,
    name: a.name,
    cityId: a.city_id,
  }));
  // A-07: the supported currencies are the distinct country currencies.
  const byCurrency = new Map<string, string[]>();
  for (const c of referenceData.countries) {
    byCurrency.set(c.currency, [...(byCurrency.get(c.currency) ?? []), c.code]);
  }
  const currencies = [...byCurrency.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([code, countryCodes]) => ({ _id: code, code, countryCodes: [...countryCodes].sort() }));

  return { countries, cities, airports, attractions, currencies };
}

/** Upserts the reference data by _id (it is read-only data, so it is simply replaced). */
export async function seedReferenceData(connection: Connection) {
  const data = buildReferenceData();
  const sets = [
    ['Country', data.countries],
    ['City', data.cities],
    ['Airport', data.airports],
    ['Attraction', data.attractions],
    ['Currency', data.currencies],
  ] as const;
  const counts: Record<string, number> = {};
  for (const [name, docs] of sets) {
    const model = getModel(connection, name);
    await model.bulkWrite(
      docs.map((doc) => ({ replaceOne: { filter: { _id: doc._id }, replacement: doc, upsert: true } })),
      { ordered: true },
    );
    counts[name] = docs.length;
  }
  return counts;
}
