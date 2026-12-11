// Owner: Member 3. FLT-03, FLT-04, FLT-05: browser checks of the flight forms. They mirror the backend DTOs
// (flight.dto.ts, update-flight.dto.ts, cabin.dto.ts); the backend checks everything again, including the rules that
// need the airports' time zones (arrival after departure, departure in the future). Numbers are typed as text and
// converted here, so an empty box is an error and not a silent 0.
import { z } from 'zod';
import { CABIN_CLASSES } from './flight-form-utils';

const whole = (message: string) => z.string().trim().regex(/^\d+$/, message).transform(Number);

const flightNumber = z
  .string()
  .trim()
  .transform((value) => value.toUpperCase())
  .pipe(z.string().regex(/^[A-Z0-9]{2,8}$/, 'Use 2-8 letters or digits, e.g. MS777'));

const airport = (message: string) => z.string().min(1, message);

/** A datetime-local input gives "YYYY-MM-DDTHH:mm": the wall-clock time at that airport, never the browser's zone. */
const localDateTime = (message: string) => z.string().trim().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, message);

const scheduleShape = {
  departureAirport: airport('Choose the departure airport'),
  arrivalAirport: airport('Choose the arrival airport'),
  departureLocal: localDateTime('Choose the departure date and time'),
  arrivalLocal: localDateTime('Choose the arrival date and time'),
};

const differentAirports = (value: { departureAirport: string; arrivalAirport: string }) =>
  value.departureAirport !== value.arrivalAirport;
const differentAirportsIssue = { message: 'Choose a different airport from the departure airport', path: ['arrivalAirport'] };

/** FLT-03: a new flight. */
export const createFlightSchema = z.object({ flightNumber, ...scheduleShape }).refine(differentAirports, differentAirportsIssue);

/** FLT-05: the airports and local times of an existing flight (the flight number cannot change). */
export const scheduleSchema = z.object(scheduleShape).refine(differentAirports, differentAirportsIssue);

/** FLT-04, FLT-05: fare in the platform currency EGP (more than 0, at most 2 decimals), seats, free bags and the bag weight limit. */
const cabinShape = {
  seatsTotal: whole('Enter a whole number of seats').pipe(z.number().min(1, 'At least 1 seat')),
  price: z
    .string()
    .trim()
    .regex(/^\d+(\.\d{1,2})?$/, 'Enter a price with at most 2 decimals, e.g. 250 or 99.50')
    .transform(Number)
    .pipe(z.number().min(0.01, 'The price must be more than 0')),
  freeBags: whole('Enter a whole number, 0 or more'),
  maxBagKg: z
    .string()
    .trim()
    .regex(/^\d+(\.\d+)?$/, 'Enter the heaviest allowed bag in kg, e.g. 23')
    .transform(Number)
    .pipe(z.number().min(1, 'At least 1 kg')),
};

/** FLT-05: edit a cabin. */
export const cabinSchema = z.object(cabinShape);

/** FLT-04: add a cabin of a class the flight does not have yet. */
export const addCabinSchema = z.object({
  // A text input (the empty first option is ""), then checked against the four classes.
  cabinClass: z.string().min(1, 'Choose a cabin class').pipe(z.enum(CABIN_CLASSES, { message: 'Choose a cabin class' })),
  ...cabinShape,
});

/** FLT-01 (admin): a new airline. The same rules as the moderator's profile form. */
export { airlineProfileSchema as createAirlineSchema } from './airline-schemas';
