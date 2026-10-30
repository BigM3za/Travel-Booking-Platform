# API conventions (every module)

| | |
|---|---|
| **Status** | In force from Phase 2 (2026-10-30). Owner: **Member 1**. Changes go through the Team Leader. |
| **Requirements** | GEN-02, GEN-05, GEN-13, ACC-19, GEN-06, CLAUDE.md "Rules for every endpoint" |
| **Example to copy** | `backend/src/reference-data/` and `backend/test/e2e/reference-data.e2e-spec.ts` |

## 1. Paths and modules
- Every route is under `/api`; the global prefix adds it, so `@Controller('flights')` serves `/api/flights`.
- Work only in your module folder (`backend/src/<module>/`; owners are listed in each folder's README.md). Your module already registers your schemas; add your controllers and providers to it.
- Declare static routes before parameter routes in the same controller: `/posts/mine` before `/posts/:id`, `/flights/search` before `/flights/:id`, `/itineraries/public/...` before `/itineraries/:id`, `/days/reorder` before `/days/:dayId`.

## 2. Validation (GEN-02, GEN-13)
The global `ValidationPipe` runs with `whitelist`, `forbidNonWhitelisted` and `transform`:
- Every body, query and param is a DTO class with class-validator decorators. Unknown fields get a 400.
- Query numbers need `@Type(() => Number)` (class-transformer).
- Nested objects need `@ValidateNested()` and `@Type(() => ChildDto)`.
- Shared limits come from `common/constants.ts` (`LIMITS`, `MAX_IMAGES_PER_ENTITY`, …), never literals.
- Rules that need the database (for example "departure not in the past" or "no overlap") live in your service.

## 3. The single error shape
Every error, from any module, is returned as:
```json
{
  "statusCode": 409,
  "error": "Conflict",
  "code": "NOT_ENOUGH_SEATS",
  "message": "Only 2 seats left in Economy",
  "details": [{ "field": "passengers", "messages": ["..."] }],
  "path": "/api/flight-bookings/hold",
  "timestamp": "2026-11-03T10:00:00.000Z"
}
```
- **Throw a Nest exception** and let the global filter format it:
  ```ts
  throw new ConflictException({ code: 'NOT_ENOUGH_SEATS', message: 'Only 2 seats left in Economy' });
  throw new NotFoundException({ code: 'FLIGHT_NOT_FOUND', message: 'Flight not found' });
  throw new ForbiddenException(); // code defaults to FORBIDDEN
  ```
- **Codes** are UPPER_SNAKE_CASE and stable. If you don't give one, the HTTP default is used (`BAD_REQUEST`, `UNAUTHORIZED`, `FORBIDDEN`, `NOT_FOUND`, `CONFLICT`, …).
- **Produced automatically:**
  - `VALIDATION_FAILED` (400, with `details`): DTO validation and Mongoose validation
  - `INVALID_ID` (400): a malformed ObjectId
  - `INVALID_SORT` (400)
  - `DUPLICATE` (409): a unique-index violation
  - `INTERNAL_ERROR` (500): logged on the server, with no internals in the response
- **Private resources:** for another user's booking or itinerary, return 404 (or 403). Don't reveal that it exists (ACC-11).

## 4. Lists: pagination, filters and sort (GEN-05)
- **Query DTO:** extend `ListQueryDto` with your filters. It brings `page` (default 1), `limit` (default **10**, max 50) and `sort` (`field` or `-field`).
  ```ts
  export class PostsQueryDto extends ListQueryDto {
    @IsOptional() @IsString() tag?: string;
  }
  ```
- **Service:** return `paginate(model, filter, query, { allowedSort: ['publishedAt', 'interactionScore'], defaultSort: '-publishedAt' })`. A sort field that isn't allowed gets 400 `INVALID_SORT`.
- **Response:** the envelope is `{ items, page, limit, total, totalPages }`. An empty result is `200` with `items: []` (GEN-04), never an error.
- **Swagger:** document the list with `@ApiPaginatedResponse(ItemDto)`.

## 5. Swagger (graded through Swagger UI)
- `@ApiTags('<Module name>')` on every controller.
- `@ApiOperation({ summary: 'FLT-22: Hold seats' })`. The summary **starts with the Excel requirement ID**.
- Request and response DTOs with `@ApiProperty({ example })`, so Swagger shows real examples.
- Errors: `@ApiStandardErrors(400, 401, 403, 404, 409)`, using the statuses the endpoint can return.
- Protected endpoints: `@ApiCookieAuth('cookie')` (the scheme name is exported as `COOKIE_AUTH` from `src/app.setup.ts`).
- The Swagger UI is at **http://localhost:3000/api/docs**, and the JSON at `/api/docs-json`.

## 6. Authentication and access (Member 2 provides the guards)
- **Cookies:** the JWTs live only in httpOnly cookies `access_token` and `refresh_token` (`ACCESS_TOKEN_COOKIE` and `REFRESH_TOKEN_COOKIE` in `common/constants.ts`). They are never returned in a response body (ACC-19).
- **Guest endpoints:** searches, public posts, public itineraries and reference data are marked `@Public()` (`common/decorators/public.decorator.ts`). Everything else requires login once Member 2's global guard is registered.
- **Further checks, in Member 2's guards:** `@Roles(...)`, ownership checks on private resources, and the moderator-assignment check (a moderator manages only their one airline or hotel).

## 7. Shared helpers
| Need | Use |
|---|---|
| Local times and airport or hotel "today" | `common/time.ts`: `localToUtc`, `utcToLocal`, `localDateOf`, `todayIn`, `dateOnlyToUtc`, `addDays` |
| Money | `common/money.ts`: `roundMoney` after every percentage, `toMinorUnits` for Stripe (A-42) |
| Passwords | `common/security/password.ts`: `hashPassword`, `verifyPassword`, `isValidPassword` (A-51) |
| Booking states | `canTransition()` in `common/enums/booking.enum.ts` plus a conditional update on the current status |
| Reference IDs | `ReferenceDataService.cityExists()` and `countryExists()`, or the exported models |
| Stripe webhook body | `req.rawBody` (Buffer); `main.ts` creates the app with `rawBody: true` |
| Scheduled jobs | `@Cron(...)` from `@nestjs/schedule`; `ScheduleModule` is already registered |
| Audit, notifications, uploads, exchange rates | `AuditLogService`, `NotificationsService`, `UploadsService` and `ImageUploadInterceptor`, `ExchangeRatesService`: see [shared-services.md](shared-services.md) |
| The logged-in user | `request.user` as `AuthUser` (`common/auth/auth-user.ts`), filled by Member 2's guard (A-53) |

## 8. Tests
- Copy `test/e2e/reference-data.e2e-spec.ts`. `createTestApp()` (in `test/utils/test-app.ts`) boots the real app on an in-memory replica set, so transactions work and Atlas is never touched.
- Arrange data through `t.connection` or through the API. `t.http` is a supertest agent that keeps cookies between requests, like a browser.
- Cover every acceptance criterion and the failure cases (wrong role, not the owner, invalid input, unavailable inventory). Booking modules also need the concurrency test.
- **Run:** `npm test` (everything), `npm run test:e2e`, `npm run test:schemas`.
