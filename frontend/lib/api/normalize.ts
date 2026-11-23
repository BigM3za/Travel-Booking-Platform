// Owner: Member 1. The backend mixes `_id` (plain Mongo documents) and `id` (account, booking and payment
// views): audit F6. Every API helper passes responses through normalizeIds, so frontend code only ever uses
// `id`. Ids are strings (ObjectIds arrive as strings in JSON).

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

/**
 * Returns a copy where every object that has `_id` gets `id` (as a string) instead, at any depth.
 * An object that already has `id` keeps it, and its `_id` is dropped.
 */
export function normalizeIds<T = unknown>(value: unknown): T {
  return normalize(value as Json) as T;
}

function normalize(value: Json): Json {
  if (Array.isArray(value)) return value.map(normalize);
  if (value === null || typeof value !== 'object') return value;
  const result: { [key: string]: Json } = {};
  for (const [key, child] of Object.entries(value)) {
    if (key === '_id') continue;
    result[key] = normalize(child);
  }
  if ('_id' in value && !('id' in value) && value._id !== null && value._id !== undefined) {
    result.id = String(value._id);
  }
  return result;
}
