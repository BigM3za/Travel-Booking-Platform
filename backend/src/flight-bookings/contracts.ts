// Owner: Member 4. Draft cross-module names stay here until Members 3 and 6
// publish their code-level contracts.
import { BookingStatus, ExpiryReason } from '../common/enums';

export const FLIGHT_BOOKING_CONTRACT = {
  inventory: {
    available: 'seatsAvailable',
    held: 'seatsHeld',
    booked: 'seatsBooked',
    operations: {
      hold: 'hold',
      confirm: 'confirm',
      release: 'release',
      cancelBooked: 'cancelBooked',
    },
  },
  states: BookingStatus,
  expiryReasons: ExpiryReason,
  providerCancellation: 'cancelBookingsForFlight',
} as const;
