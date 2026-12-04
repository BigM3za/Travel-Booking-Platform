// Owner: Member 7. ITN-10: an empty time explicitly clears an existing activity time.
import { expect, test } from '@playwright/test';
import { activitySchema } from '../../components/itineraries/activity-form';

test('sends null when the optional activity time is cleared', () => {
  const payload = activitySchema.parse({ name: 'Visit the museum', description: '', time: '', amount: '', currency: 'USD' });
  expect(payload.time).toBeNull();
  expect(payload.cost).toBeNull();
});

test('keeps a valid activity time in the update payload', () => {
  const payload = activitySchema.parse({ name: 'Visit the museum', description: '', time: '09:30', amount: '', currency: 'USD' });
  expect(payload.time).toBe('09:30');
});
