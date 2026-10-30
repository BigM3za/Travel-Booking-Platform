// Owner: Member 1 (metadata key); honoured by Member 2's global auth guard.
// Marks an endpoint that guests may call without logging in (searches, public posts, reference data).
// Everything else requires authentication once Member 2's guard is registered.
import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';

export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
