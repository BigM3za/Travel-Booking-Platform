// Owner: Member 1. Connection-wide Mongoose plugin: documents converted with toJSON/toObject never show
// Mongoose's internal "__v" version key in API responses. Lean queries skip toJSON, so paginate()
// projects "__v" out by default as well.
import { Schema } from 'mongoose';

export function removeVersionKeyFromJson(schema: Schema<any>): void {
  for (const option of ['toJSON', 'toObject'] as const) {
    const existing = (schema.get(option) ?? {}) as object;
    schema.set(option, { ...existing, versionKey: false } as never);
  }
}
