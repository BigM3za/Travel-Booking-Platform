// Owner: Member 1. The run-time plan of the evaluation seed: the Seed List (seed-list.ts) with the second city
// chosen for this run. By default it is SECOND_CITY (Luxor / LXR). With --second-city=<official city id> every
// row that uses Luxor uses that official city instead (A-72):
//  - F1 and F2 fly Cairo <-> that city's official airport (same cabins and prices);
//  - H4 is in that city; I1, I2 and I4 use it for their "Luxor" days and intercity transport, and list its
//    country next to Egypt (the itinerary pages name cities per country);
//  - rows that would share the new route or airport move to another official airport: F6 (history), F7,
//    F10/F11 and EMPTY. F3, F4 and F5 never move: a city whose airport they use is refused.
// Every amount stays as in the pack. Reference data is never invented: the city and airport must be official.
import { EvalRefusedError } from './eval-config';
import { EMPTY_SEARCH, FLIGHTS, FlightSpec, HOTELS, MAIN_CITY, SECOND_CITY } from './seed-list';

export interface SecondCity {
  cityId: string;
  airport: string;
  label: string;
  countryCode: string;
  zone: string;
  /** True when it replaces the pack's Luxor (--second-city). */
  substituted: boolean;
}

export interface EvalPlan {
  secondCity: SecondCity;
  flights: FlightSpec[];
  empty: { from: string; to: string; day: number };
  h4: { name: string; address: string; description: string };
  /** I1, I2 and I4's countries. */
  itineraryCountries: string[];
  /** Mode of the Cairo -> second city transport in I2 and I4. */
  intercityMode: string;
  /** I1's four activities, one per day. */
  i1Activities: string[];
  i2Title: string;
  /** What differs from the pack, in plain words (printed at the top of the kit and the check). */
  changes: string[];
}

/** The reference data the plan needs (the shape of buildReferenceData()). */
export interface PlanReference {
  cities: { _id: string; name: string; countryCode: string }[];
  airports: { _id: string; cityId: string; timezone: string }[];
  attractions?: { _id: string; name: string; cityId: string }[];
}

/** Rough flying time from Cairo per official airport (minutes), for the moved and substituted flights. */
const MINUTES_FROM_CAIRO: Record<string, number> = { LXR: 65, DXB: 225, RUH: 150, LHR: 300, CDG: 290, FRA: 270, JFK: 660, HND: 720 };
/** Airports of rows that never move (F3 CAI-RUH, F4 CAI-LHR, F5 CAI-CDG): the second city may not use them. */
const FIXED_ROUTE_AIRPORTS: Record<string, string> = { RUH: 'F3', LHR: 'F4', CDG: 'F5' };

export function buildEvalPlan(reference: PlanReference, requestedCityId: string = SECOND_CITY.cityId): EvalPlan {
  const cityId = requestedCityId.trim().toLowerCase();
  const substituted = cityId !== SECOND_CITY.cityId;
  const city = reference.cities.find((c) => c._id === cityId);
  const airport = reference.airports.find((a) => a.cityId === cityId);

  if (!substituted && (!city || !airport || airport._id !== SECOND_CITY.airport)) {
    const missing: string[] = [];
    if (!city) missing.push(`city "${SECOND_CITY.cityId}" (${SECOND_CITY.label}, country EG) in Cities.csv`);
    if (!reference.airports.find((a) => a._id === SECOND_CITY.airport)) missing.push(`airport "${SECOND_CITY.airport}" (city_id ${SECOND_CITY.cityId}, with its IANA time_zone) in Airports.csv`);
    if (city && city.countryCode !== MAIN_CITY.countryCode) missing.push(`city "${SECOND_CITY.cityId}" must be in country EG`);
    throw new EvalRefusedError(
      'Refusing to seed: the official reference datasets (docs/requirements/Mock Data.xlsx, exported to ' +
        'backend/src/seed/data/reference-data.json) are missing what the Seed List needs for F1, F2, H4, I1, I2 and I4:\n - ' +
        (missing.length ? missing : [`airport "${SECOND_CITY.airport}" for city "${SECOND_CITY.cityId}"`]).join('\n - ') +
        '\nNothing was written. Add the updated official datasets, run `python -I docs/requirements/scripts/parse_excel.py`, ' +
        'then seed again. These records are never invented. Until then, --second-city=<official city id> uses another official city (A-72).',
    );
  }
  if (!city) throw new EvalRefusedError(`Refusing to seed: --second-city=${cityId} is not an official city id (Cities.csv). Official ids: ${reference.cities.map((c) => c._id).join(', ')}.`);
  if (cityId === MAIN_CITY.cityId) throw new EvalRefusedError('Refusing to seed: --second-city must differ from Cairo, the main city of the Seed List.');
  if (!airport) throw new EvalRefusedError(`Refusing to seed: the official data has no airport in "${cityId}" (Airports.csv), so F1 and F2 can't fly there.`);
  if (FIXED_ROUTE_AIRPORTS[airport._id]) {
    throw new EvalRefusedError(`Refusing to seed: ${city.name} (${airport._id}) is on ${FIXED_ROUTE_AIRPORTS[airport._id]}'s route, which must stay off the Cairo - second city route. Choose another official city (frankfurt is recommended).`);
  }

  const secondCity: SecondCity = { cityId, airport: airport._id, label: city.name, countryCode: city.countryCode, zone: airport.timezone, substituted };
  const changes: string[] = [];
  const minutes = (iata: string) => MINUTES_FROM_CAIRO[iata] ?? 240;
  const flights: FlightSpec[] = FLIGHTS.map((f) => ({ ...f, cabins: f.cabins.map((c) => ({ ...c })) }));
  const flight = (key: string) => flights.find((f) => f.key === key)!;

  // F1 and F2: Cairo <-> the second city, same cabins and prices.
  flight('F1').to = secondCity.airport;
  flight('F2').from = secondCity.airport;
  if (substituted) {
    flight('F1').durationMinutes = minutes(secondCity.airport);
    flight('F2').durationMinutes = minutes(secondCity.airport);
    changes.push(`F1 ${MAIN_CITY.airport} -> ${secondCity.airport} and F2 ${secondCity.airport} -> ${MAIN_CITY.airport} (instead of LXR), same days, cabins and prices.`);
  }

  // Rows that may move so the Cairo - second city route and airport belong to F1/F2 only.
  const taken = new Set([secondCity.airport, MAIN_CITY.airport, ...Object.keys(FIXED_ROUTE_AIRPORTS)]);
  const relocate = (key: string, side: 'from' | 'to', preferences: string[], why: string) => {
    const spec = flight(key);
    const current = spec[side];
    if (current !== secondCity.airport) return;
    const official = new Set(reference.airports.map((a) => a._id));
    const next = preferences.find((iata) => official.has(iata) && !taken.has(iata) && iata !== current);
    if (!next) throw new EvalRefusedError(`Refusing to seed: no free official airport for ${key} after substituting ${secondCity.label}.`);
    spec[side] = next;
    spec.durationMinutes = minutes(next);
    changes.push(`${key} moved from ${current} to ${next} (${why}).`);
  };
  relocate('F6', 'to', ['DXB', 'HND', 'JFK'], 'it would share the substituted route');
  relocate('F7', 'to', ['JFK', 'HND', 'DXB', 'FRA'], 'it would share the substituted airport');
  taken.add(flight('F7').to);
  const f10 = flight('F10');
  if (f10.from === secondCity.airport) {
    relocate('F10', 'from', ['DXB', 'FRA', 'HND', 'JFK'], 'it would share the substituted airport');
    flight('F11').to = f10.from;
    flight('F11').durationMinutes = f10.durationMinutes;
    changes.push(`F11 now flies ${MAIN_CITY.airport} -> ${f10.from}, back to F10's origin.`);
  }
  taken.add(f10.from);

  // EMPTY: a Cairo route with no flight on that day.
  let empty = { ...EMPTY_SEARCH };
  const busy = (to: string) => flights.some((f) => f.from === empty.from && f.to === to && f.day === empty.day);
  if (empty.to === secondCity.airport || busy(empty.to)) {
    const next = ['HND', 'JFK', 'DXB', 'FRA', 'RUH', 'CDG', 'LHR'].find((iata) => iata !== secondCity.airport && reference.airports.some((a) => a._id === iata) && !busy(iata));
    if (!next) throw new EvalRefusedError('Refusing to seed: no official route is left for the EMPTY search.');
    changes.push(`EMPTY moved from ${empty.from} -> ${empty.to} to ${empty.from} -> ${next}.`);
    empty = { ...empty, to: next };
  }

  const attraction = reference.attractions?.find((a) => a.cityId === cityId)?.name;
  const h4 = substituted
    ? { name: `${city.name} Riverside Hotel`, address: `1 Central Avenue, ${city.name}`, description: `A quiet hotel in central ${city.name}, close to the old town.` }
    : { name: HOTELS.H4.name, address: HOTELS.H4.address, description: HOTELS.H4.description };
  const itineraryCountries = secondCity.countryCode === MAIN_CITY.countryCode ? [MAIN_CITY.countryCode] : [MAIN_CITY.countryCode, secondCity.countryCode];
  if (substituted) {
    changes.push(`H4 "${h4.name}" is in ${city.name} (instead of Luxor); rooms free D+7 to D+9.`);
    changes.push(`I1 days 3-4, I2 days 4-5 and I4 day 2 are in ${city.name}; the Cairo -> ${city.name} transport keeps its amounts (I4 still totals 4,500 EGP).`);
    if (itineraryCountries.length > 1) changes.push(`I1, I2 and I4 list countries EG and ${secondCity.countryCode} (the pack says Egypt only): the itinerary pages name each city by its country.`);
  }
  return {
    secondCity,
    flights,
    empty,
    h4,
    itineraryCountries,
    intercityMode: secondCity.countryCode === MAIN_CITY.countryCode ? 'Train' : 'Flight',
    i1Activities: substituted
      ? ['Egyptian Museum visit', 'Khan el-Khalili bazaar', attraction ? `Visit ${attraction}` : `${city.name} old town`, `${city.name} walking tour`]
      : ['Egyptian Museum visit', 'Khan el-Khalili bazaar', 'Karnak Temple at sunrise', 'Valley of the Kings'],
    i2Title: `Nile journey: Cairo to ${substituted ? city.name : SECOND_CITY.label}`,
    changes,
  };
}

/** One line for the top of the kit and the check output. */
export function describeSubstitution(plan: Pick<EvalPlan, 'secondCity' | 'changes'>): string {
  const c = plan.secondCity;
  return c.substituted
    ? `SECOND CITY SUBSTITUTED: ${c.label} (${c.cityId}, airport ${c.airport}, ${c.countryCode}, ${c.zone}) replaces Luxor (LXR), which is not in the official datasets yet (A-72). ${plan.changes.join(' ')}`
    : `Second city: ${c.label} (${c.cityId}, airport ${c.airport}), as in the pack.`;
}
