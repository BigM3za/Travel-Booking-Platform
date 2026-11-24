// Owner: Member 1. GEN-08: the browser-side check of an image before it is uploaded. It mirrors the backend
// rule (backend/src/uploads: JPG or PNG, at most 5 MB). It is a convenience only: the backend checks the
// type again from the file's first bytes and answers INVALID_IMAGE_TYPE, IMAGE_TOO_LARGE or
// IMAGE_LIMIT_REACHED, and those messages are shown too.

/** backend/src/common/constants.ts MAX_IMAGE_BYTES. */
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const ACCEPTED_IMAGE_TYPES = ['image/jpeg', 'image/png'] as const;
/** For <input type="file" accept=...>. */
export const IMAGE_ACCEPT = '.jpg,.jpeg,.png,image/jpeg,image/png';

const EXTENSIONS = /\.(jpe?g|png)$/i;

/** null when the file may be uploaded, otherwise the message to show. */
export function validateImageFile(file: { name: string; size: number; type: string }): string | null {
  const typeOk = file.type
    ? (ACCEPTED_IMAGE_TYPES as readonly string[]).includes(file.type)
    : EXTENSIONS.test(file.name); // some systems don't report a type: fall back to the extension
  if (!typeOk) return 'Only JPG or PNG images can be uploaded.';
  if (file.size === 0) return 'This file is empty.';
  if (file.size > MAX_IMAGE_BYTES) return `Images can be at most 5 MB (this one is ${formatBytes(file.size)}).`;
  return null;
}

/** 5242880 -> "5 MB", 1536 -> "1.5 KB". */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB'];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${Number(value.toFixed(1))} ${units[unit]}`;
}
