// Owner: Member 1. GEN-02: where each backend validation error goes on a form. Pure logic (no React), used
// by applyApiErrors() in components/ui/form.tsx and unit-tested on its own.
//
// The backend's error envelope names each bad field with a dotted path (`passengers.0.fullName`). A path that
// matches a form field is shown next to that field. Anything else (a field the form doesn't have, or an error
// that isn't about a field, such as 409 SEATS_UNAVAILABLE) is shown once at the top of the form, so no backend
// error is ever hidden.
import { errorMessage, isApiError } from '../api/errors';

export interface ApiErrorPlan {
  /** Errors to show next to form fields (form field name -> message). */
  fields: { name: string; message: string }[];
  /** The message to show at the top of the form, if any. */
  root?: string;
}

/** True when the dotted path exists in the form values (`passengers.0.fullName`). */
export function hasPath(values: unknown, path: string): boolean {
  if (!path) return false;
  let current: unknown = values;
  for (const key of path.split('.')) {
    if (current === null || typeof current !== 'object' || !(key in current)) return false;
    current = (current as Record<string, unknown>)[key];
  }
  return true;
}

/**
 * Splits an error into field errors and a top-of-form message.
 * @param values the form's current values: a path is a form field when it exists here, so every field must
 *   have a default value (even '' or undefined) in the form's defaultValues.
 * @param fieldMap backend path -> form field name, when the form names a field differently.
 */
export function planApiErrors(error: unknown, values: unknown, fieldMap: Record<string, string> = {}): ApiErrorPlan {
  if (!isApiError(error)) return { fields: [], root: errorMessage(error) };

  const fields: ApiErrorPlan['fields'] = [];
  const unplaced: string[] = [];
  for (const [path, messages] of Object.entries(error.fieldErrors)) {
    const name = fieldMap[path] ?? path;
    const message = messages.join(' ');
    if (hasPath(values, name)) fields.push({ name, message });
    else if (message) unplaced.push(message);
  }

  if (fields.length > 0 && unplaced.length === 0) return { fields };
  if (unplaced.length === 0) return { fields, root: error.message };
  return { fields, root: error.message ? `${error.message}: ${unplaced.join('; ')}` : unplaced.join('; ') };
}
