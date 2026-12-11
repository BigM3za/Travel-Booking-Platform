# Member 2 authentication contract

Owner: Ziad Abdou (Member 2). Implements A-15 to A-19, A-41, A-51 and A-53 using the existing `common/auth/auth-user.ts` shape. Available after the `member-2` implementation PR is merged.

```ts
import { CurrentUser, Roles, AssignedProvider } from '../accounts/decorators/access.decorators';
import { assertOwner, assertModeratorAssignment } from '../accounts/access';
import { Public } from '../common/decorators/public.decorator';
import type { AuthUser } from '../common/auth/auth-user';
import { Role, ProviderType } from '../common/enums';

// A route already requires authentication unless marked @Public().
@Get(':id')
@Roles(Role.USER)
read(@CurrentUser() user: AuthUser, @Param() params: IdParamDto) {
  // Load using BOTH resource id and owner id, or assertOwner(user, resource.ownerId).
  // Return 404 for a different owner. Do not give admins blanket access to private itineraries.
}

@Patch(':id')
@Roles(Role.AIRLINE_MODERATOR)
@AssignedProvider(ProviderType.AIRLINE, 'id')
updateAirline() { /* id here MUST be the airline's id */ }
```

For a flight, room or booking URL, load the resource first and call `assertModeratorAssignment(user, providerType, resourceProviderId)`. Never compare an assignment to the flight/room/booking ID itself. Admin booking access is explicit through ACC-17; ownership helpers do not automatically bypass restrictions for admins.

- `@Public()` provides optional auth: no cookie means guest, a valid cookie fills `request.user`, an invalid supplied cookie returns 401.
- `@Roles(...)` limits authenticated roles; `@CurrentUser()` returns the existing `AuthUser` interface.
- `@AssignedProvider(type, param)` activates the global assignment guard. It requires the exact matching moderator role and provider ID; use separate admin endpoints for admin access.
- Internal `@SkipAuth()` is for auth endpoints only. Do not use it for application routes.
- User status and session validity are checked per request. `SUSPENDED` and `DEACTIVATED` yield distinct 403 codes. Missing/invalid/expired credentials yield 401.
- Temporary-password users can only call auth/me, auth/change-password and auth/logout.
- Login and refresh issue both httpOnly cookies with `Path=/` so same-origin Next.js page requests and API requests carry the session. Refresh and sign-in with an existing cookie expire the old `/api` copies. Logout, password change and self-deactivation clear both paths.
- Cookie names stay `access_token` / `refresh_token`; Swagger scheme stays `cookie`.
- Every deployment needs distinct `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` values of at least 32 bytes. The team leader supplies them privately. No `.env` was read or changed by this work.
- In tests only, `createTestApp({ fakeAuth: true })` overrides JwtAuthGuard. New authentication tests must use the default real guard. There is no production test-header bypass.
