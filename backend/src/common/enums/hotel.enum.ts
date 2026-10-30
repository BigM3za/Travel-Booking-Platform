// Owner: Member 1 (shared). Used by Members 5 and 6 (docs/contracts/room-availability.md).

/** HTL-06, HTL-08, HTL-18, A-45: what occupies one room for one night. */
export enum RoomNightKind {
  HELD = 'HELD',
  BOOKED = 'BOOKED',
  BLOCKED = 'BLOCKED',
}
