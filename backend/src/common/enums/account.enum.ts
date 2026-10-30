// Owner: Member 1 (shared). Used by Member 2's guards and every module.

/** ACC-04, ACC-13, ACC-18: the four roles. Admins are only created by the seed. */
export enum Role {
  USER = 'USER',
  ADMIN = 'ADMIN',
  AIRLINE_MODERATOR = 'AIRLINE_MODERATOR',
  HOTEL_MODERATOR = 'HOTEL_MODERATOR',
}

/** ACC-12, ACC-15, ACC-16, A-18: checked on every authenticated request. */
export enum AccountStatus {
  ACTIVE = 'ACTIVE',
  SUSPENDED = 'SUSPENDED',
  DEACTIVATED = 'DEACTIVATED',
}

/** ACC-13, ACC-15, A-19: a moderator manages exactly one provider of one type. */
export enum ProviderType {
  AIRLINE = 'AIRLINE',
  HOTEL = 'HOTEL',
}
