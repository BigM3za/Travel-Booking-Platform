// Owner: Member 1. Joins class names, skipping false, null and undefined: cx('a', isOn && 'b').
export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(' ');
}
