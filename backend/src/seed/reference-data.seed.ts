// Owner: Member 1. GEN-12, FLT-02, A-01, A-02, A-07, A-43.
// The official reference datasets (Mock Data.xlsx, exported verbatim to data/reference-data.json by
// docs/requirements/scripts/parse_excel.py), seeded with their ORIGINAL identifiers as _id.
// Airport time zones come from the official Airports.csv `time_zone` column (2026-11-03 update, A-01).
// The only additions are each city's time zone (taken from its airport, A-02) and the supported-currency
// list derived from the countries (A-07).
import { IANAZone } from 'luxon';
import { Connection } from 'mongoose';
import { getModel } from '../database/schema-registry';
import referenceData from './data/reference-data.json';

/** The shape of data/reference-data.json (the official rows, original column names). */
export type ReferenceSource = typeof referenceData;

/** The official data can't be seeded as it is. Nothing has been written when this is thrown. */
export class ReferenceDataError extends Error {}

export interface CreatedTotal {
  total: number;
  created: number;
}

/** A-01: the airport's IANA zone, straight from the official `time_zone` column. */
function airportZone(a: ReferenceSource['airports'][number]): string {
  const zone = (a.time_zone ?? '').trim();
  if (!zone) {
    throw new ReferenceDataError(
      `Airport "${a.iata_code}" has no time_zone in Mock Data.xlsx Airports.csv. ` +
        'Every airport needs its official IANA time zone; fix the file and rerun docs/requirements/scripts/parse_excel.py.',
    );
  }
  if (!IANAZone.isValidZone(zone)) {
    throw new ReferenceDataError(
      `Airport "${a.iata_code}" has time_zone "${zone}" in Mock Data.xlsx Airports.csv, which is not a valid IANA time zone.`,
    );
  }
  return zone;
}

/**
 * The documents to store, in schema shape. Pure: no database access. Throws a ReferenceDataError if an
 * airport has no valid time zone or a city has no airport to take its time zone from.
 */
export function buildReferenceData(source: ReferenceSource = referenceData) {
  const countries = source.countries.map((c) => ({
    _id: c.code,
    code: c.code,
    name: c.name,
    currency: c.currency,
  }));
  const airports = source.airports.map((a) => ({
    _id: a.iata_code,
    iataCode: a.iata_code,
    name: a.name,
    cityId: a.city_id,
    countryCode: a.country_code,
    timezone: airportZone(a),
  }));

  // A-02: a city has the same zone as its airport (every official city has exactly one).
  const cityZones = new Map<string, string>();
  for (const a of airports) {
    const known = cityZones.get(a.cityId);
    if (known && known !== a.timezone) {
      throw new ReferenceDataError(
        `City "${a.cityId}" has airports in different time zones (${known}, ${a.timezone}); A-02 needs one zone per city.`,
      );
    }
    cityZones.set(a.cityId, a.timezone);
  }
  const cities = source.cities.map((c) => {
    const timezone = cityZones.get(c.city_id);
    if (!timezone) {
      throw new ReferenceDataError(
        `City "${c.city_id}" has no airport in Mock Data.xlsx Airports.csv, so it has no time zone (A-02).`,
      );
    }
    return { _id: c.city_id, cityId: c.city_id, name: c.name, countryCode: c.country_code, timezone };
  });

  const attractions = source.attractions.map((a) => ({
    _id: a.attraction_id,
    attractionId: a.attraction_id,
    name: a.name,
    cityId: a.city_id,
  }));
  // A-07 (confirmed by PDF §5.1): the supported currencies are the distinct country currencies.
  const byCurrency = new Map<string, string[]>();
  for (const c of source.countries) {
    byCurrency.set(c.currency, [...(byCurrency.get(c.currency) ?? []), c.code]);
  }
  const currencies = [...byCurrency.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([code, countryCodes]) => ({ _id: code, code, countryCodes: [...countryCodes].sort() }));

  return { countries, cities, airports, attractions, currencies };
}

export type ReferenceData = ReturnType<typeof buildReferenceData>;

/** The IANA zone of every airport (by IATA code) and every city (by city_id), for the demo data. */
export function timezoneMaps(data: ReferenceData) {
  return {
    airports: new Map(data.airports.map((a) => [a._id, a.timezone])),
    cities: new Map(data.cities.map((c) => [c._id, c.timezone])),
  };
}

/**
 * Upserts the reference data by _id. Every run refreshes the official values with $set, so the
 * database always matches the official file and new official rows are added. Nothing is deleted.
 */
export async function seedReferenceData(
  connection: Connection,
  data: ReferenceData = buildReferenceData(),
): Promise<Record<string, CreatedTotal>> {
  const sets = [
    ['Country', data.countries],
    ['City', data.cities],
    ['Airport', data.airports],
    ['Attraction', data.attractions],
    ['Currency', data.currencies],
  ] as const;

  // Validate everything against the schemas before the first write.
  for (const [name, docs] of sets) {
    const model = getModel(connection, name);
    for (const doc of docs) await new model(doc).validate();
  }

  const counts: Record<string, CreatedTotal> = {};
  for (const [name, docs] of sets) {
    const model = getModel(connection, name);
    const result = await model.bulkWrite(
      docs.map(({ _id, ...fields }) => ({ updateOne: { filter: { _id }, update: { $set: fields }, upsert: true } })),
      { ordered: true },
    );
    counts[name] = { total: docs.length, created: result.upsertedCount };
  }
  return counts;
}
