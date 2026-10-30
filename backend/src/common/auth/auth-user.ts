// Owner: Member 1 (contract) / Member 2 (implementation). A-53. TO CONFIRM BY MEMBER 2.
//
// The shape Member 2's JwtAuthGuard puts on `request.user` for every authenticated request.
// Shared services and other modules read the logged-in user only through this interface, so they
// don't depend on how login works. Member 2's @CurrentUser() decorator returns this object.
import { ProviderType, Role } from '../enums';

export const REQUEST_USER_KEY = 'user';

export interface AuthUser {
  /** User._id as a string. */
  id: string;
  email: string;
  role: Role;
  /** Only for AIRLINE_MODERATOR and HOTEL_MODERATOR (ACC-13). */
  moderatorAssignment?: { providerType: ProviderType; providerId: string };
}
