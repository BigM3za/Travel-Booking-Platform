// Owner: Member 1 (shared). Used by Members 3 and 4.

/** FLT-04: the fixed cabin set, each at most once per flight. */
export enum CabinClass {
  ECONOMY = 'ECONOMY',
  PREMIUM_ECONOMY = 'PREMIUM_ECONOMY',
  BUSINESS = 'BUSINESS',
  FIRST = 'FIRST',
}

/** FLT-12(b): adult 12+, child 2-11, infant under 2 (10% of the fare, no seat). */
export enum PassengerType {
  ADULT = 'ADULT',
  CHILD = 'CHILD',
  INFANT = 'INFANT',
}

/** FLT-30, A-38: only SCHEDULED flights are searchable, editable or bookable. */
export enum FlightStatus {
  SCHEDULED = 'SCHEDULED',
  CANCELLED = 'CANCELLED',
  DEPARTED = 'DEPARTED',
}

/** FLT-12(a): one booking with one or two segments. */
export enum TripType {
  ONE_WAY = 'ONE_WAY',
  ROUND_TRIP = 'ROUND_TRIP',
}
