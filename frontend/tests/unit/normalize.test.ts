// Audit F6: the backend mixes _id and id; the frontend only ever sees id.
import { expect, test } from '@playwright/test';
import { normalizeIds } from '../../lib/api/normalize';

test('turns _id into a string id at every depth, including arrays', () => {
  const input = {
    _id: '6720f1c2a1b2c3d4e5f60718',
    title: 'Booking confirmed',
    link: { resourceType: 'FLIGHT_BOOKING', resourceId: 'x' },
    items: [{ _id: 'EG', name: 'Egypt' }, { _id: 7 }],
  };
  expect(normalizeIds(input)).toEqual({
    id: '6720f1c2a1b2c3d4e5f60718',
    title: 'Booking confirmed',
    link: { resourceType: 'FLIGHT_BOOKING', resourceId: 'x' },
    items: [{ id: 'EG', name: 'Egypt' }, { id: '7' }],
  });
});

test('keeps an existing id and drops the duplicate _id', () => {
  expect(normalizeIds({ id: 'a', _id: 'b' })).toEqual({ id: 'a' });
});

test('leaves primitives, null and the envelope fields alone', () => {
  expect(normalizeIds(null)).toBeNull();
  expect(normalizeIds('text')).toBe('text');
  expect(normalizeIds({ items: [], page: 1, total: 0, readAt: null })).toEqual({ items: [], page: 1, total: 0, readAt: null });
});

test('does not change the original object', () => {
  const input = { _id: '1' };
  normalizeIds(input);
  expect(input).toEqual({ _id: '1' });
});
