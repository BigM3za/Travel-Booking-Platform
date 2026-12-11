# Shared services: how to use them (PDF §8.10)

| | |
|---|---|
| **Status** | In force from Phase 3 (2026-10-30). Owner: **Member 1**. Section 1 (`AuthUser`) is **to be confirmed by Member 2**. |
| **Requirements** | GEN-01, GEN-07, GEN-08, ITN-18, A-13, A-28, A-33, A-34, A-53, A-54, A-55 |
| **Code** | `backend/src/audit/`, `notifications/`, `uploads/`, `exchange-rates/`, `common/auth/auth-user.ts` |

Every module uses these services instead of writing its own. To use one, import its module into your module and inject the service:

```ts
@Module({
  imports: [NotificationsModule, AuditModule, UploadsModule, ExchangeRatesModule /* only the ones you need */],
  ...
})
export class FlightsModule {}
```

## 1. The logged-in user: `AuthUser` (contract with Member 2, A-53)
Member 2's JwtAuthGuard puts the logged-in user on `request.user`, in this shape (`common/auth/auth-user.ts`):
```ts
interface AuthUser {
  id: string;                    // User._id
  email: string;
  role: Role;                    // USER, ADMIN, AIRLINE_MODERATOR, HOTEL_MODERATOR
  moderatorAssignment?: { providerType: ProviderType; providerId: string };
}
```
- Member 2's `@CurrentUser()` returns this object. Every module reads the user only through it.
- **Before Member 2's guard is merged, there is no `request.user`.** So `GET /api/notifications` and `PATCH /api/notifications/:id/read` answer **401 `UNAUTHORIZED`** for everyone. That's honest and expected, and they start working as soon as login exists, with no change here.
- **In tests,** `createTestApp({ fakeAuth: true })` lets a request send `.set(...asUser(user))`, and the app sees that user on `request.user`. This exists only in `test/utils/test-app.ts`, never in `src/`.
- **To confirm (Member 2):** the field names above. If you change them, tell Member 1, who updates `require-auth-user.ts` (one line).

## 2. Notifications: `NotificationsService` (GEN-01, A-34)
```ts
await this.notifications.notify(
  {
    userId: booking.userId,
    type: NotificationType.BOOKING_CONFIRMED,
    title: 'Booking confirmed',
    message: `Your flight ${flightNumber} on ${date} is confirmed. Reference ${reference}.`,
    link: { resourceType: 'FLIGHT_BOOKING', resourceId: booking._id.toString() },
  },
  session, // optional: pass your transaction session so the notification commits or rolls back with it
);

await this.notifications.notifyMany(passengerUserIds, {
  type: NotificationType.FLIGHT_CANCELLED,
  title: 'Flight cancelled',
  message: '...',
}); // one notification per distinct user
```

**Who sends what (A-34):**

| Event | Type | Sent by |
|---|---|---|
| Booking or reservation confirmed | `BOOKING_CONFIRMED` | Member 6 (payment webhook), through Member 4 for flights |
| Booking cancelled (by the user or the provider) | `BOOKING_CANCELLED` | Members 4, 6 |
| Payment failed | `PAYMENT_FAILED` | Member 6 |
| Refund created / refund status changed | `REFUND_CREATED` / `REFUND_STATUS_CHANGED` | Member 6 |
| Flight times changed | `FLIGHT_SCHEDULE_CHANGED` | Member 3 (FLT-05) |
| Flight cancelled | `FLIGHT_CANCELLED` | Member 3 (FLT-06) |
| Account suspended or reactivated | `ACCOUNT_SUSPENDED` / `ACCOUNT_REACTIVATED` | Member 2 |
| Provider deactivated or reactivated (sent to its moderators) | `PROVIDER_DEACTIVATED` / `PROVIDER_REACTIVATED` | Member 2 |

**The endpoints (Member 1):**
- `GET /api/notifications?page&limit&unread&sort`: the user's own notifications, newest first, plus `unreadCount`.
- `PATCH /api/notifications/:id/read`: owner only. Another user's notification is a 404 `NOTIFICATION_NOT_FOUND`. Marking twice keeps the first `readAt`.

## 3. Audit log: `AuditLogService` (GEN-07, A-33)
```ts
await this.audit.log(
  {
    actor: { id: admin.id, role: admin.role },   // the AuthUser who acted
    action: AuditAction.ACCOUNT_SUSPENDED,
    targetType: 'USER',
    targetId: userId,
    details: { reason },                          // small; keys like password/token/secret/hash are dropped
  },
  session, // optional
);
```
- **Who logs what:**
  - Member 2: `MODERATOR_CREATED`, `ACCOUNT_SUSPENDED`, `ACCOUNT_REACTIVATED`, `PASSWORD_RESET_BY_ADMIN`, `PROVIDER_DEACTIVATED`, `PROVIDER_REACTIVATED`
  - Member 8: `REPORT_DISMISSED`, `CONTENT_HIDDEN`, `CONTENT_UNHIDDEN`, `CONTENT_DELETED`
  - Member 3: `FLIGHT_CANCELLED`
  - Member 5: `HOTEL_CREATED` (target `HOTEL`), `ROOM_DEACTIVATED`, `ROOM_REACTIVATED`, `ROOM_DELETED`, `ROOM_DATES_BLOCKED`, `ROOM_DATES_UNBLOCKED` (target `ROOM`, with `hotelId` and, for blocks, the dates in `details`)
- **Member 2's `GET /api/admin/audit-logs`** (admin only) is one call:
  ```ts
  @Get('audit-logs')
  @ApiOperation({ summary: 'GEN-07: List audit log entries' })
  @ApiPaginatedResponse(AuditLogDto)
  list(@Query() query: AuditLogQueryDto) { return this.audit.list(query); }
  ```
  `AuditLogQueryDto` adds the filters `action`, `actorId`, `targetType`, `targetId`, `from` and `to` to `page`, `limit` and `sort` (`createdAt` or `action`; default `-createdAt`).
- The log is append-only. Nobody updates or deletes entries.

## 4. Image uploads: `UploadsService` (GEN-08, A-13, A-55)
```ts
@Post(':id/images')
@UseInterceptors(ImageUploadInterceptor)     // multipart field "image", in memory, max 5 MB, one file
@ApiImageUpload()                            // Swagger shows a file picker
@ApiOperation({ summary: 'BLG-10: Add an image to my post' })
async addImage(@Param() { id }: IdParamDto, @UploadedFile() file?: Express.Multer.File) {
  const post = await this.findOwnPost(id, user);                                   // your ownership check
  this.uploads.assertImageCapacity(post.images.length, MAX_IMAGES_PER_ENTITY, 'post'); // 409 IMAGE_LIMIT_REACHED
  const image = await this.uploads.saveImage(file);                                 // validates and stores
  post.images.push(image);                                                          // { url, mimeType, sizeBytes, originalName }
  await post.save();
  return post;
}

// Removing an image: pull the ImageRef from your document, then
await this.uploads.deleteImageFile(image.url);
```
- **Limits:** use `MAX_IMAGES_PER_ENTITY` (5) for posts, activities and hotels, and `MAX_AIRLINE_LOGOS` (1) for the airline logo. For the logo, Member 3 can instead replace the existing image and delete the old file.
- **Validation:** JPG or PNG only, checked by the declared MIME type **and** the file's first bytes, so a renamed PDF is rejected. The limit is 5 MB.
- **Errors:**
  - 400 `IMAGE_REQUIRED`
  - 400 `INVALID_IMAGE_TYPE`
  - 413 `IMAGE_TOO_LARGE`
  - 409 `IMAGE_LIMIT_REACHED`
- **Storage:** files are saved as `<random uuid>.jpg|png` in `UPLOAD_DIR` (default `backend/uploads/`, git-ignored). They are served at **`/uploads/<file>`**, outside `/api`. The stored `url` is that relative path.
- **Example to copy:** `backend/test/e2e/uploads.e2e-spec.ts`.

## 5. Exchange rates: `ExchangeRatesService` (ITN-18, A-28, A-54)
```ts
const summary = await this.exchangeRates.convertMany(
  [{ amount: 120, currency: 'EUR' }, { amount: 900, currency: 'EGP' }],
  user.preferredCurrency,  // or the ?currency= the client asked for
);
// {
//   currency: 'USD', total: 148.99, rateDate: '2026-11-03', stale: false,
//   items: [{ originalAmount: 120, originalCurrency: 'EUR', amount: 130.43, currency: 'USD', rate: 1.08695652 }, ...]
// }
const one = await this.exchangeRates.convert(100, 'USD', 'EGP');
this.exchangeRates.assertSupportedCurrency(dto.currency); // 400 UNSUPPORTED_CURRENCY
```
- **Rates:** from FXRatesAPI, with base USD and the 7 supported currencies. They are fetched **at most once per UTC day** and cached in `exchange_rates`. Other pairs are cross rates through USD, and amounts are rounded to cents.
- **If FXRatesAPI is down:** the newest cached rates are used, with `stale: true` and their `rateDate` (ITN-18, A-28). Show both in the budget summary.
- **Errors:**
  - 400 `UNSUPPORTED_CURRENCY`: not one of AED, EGP, EUR, GBP, JPY, SAR, USD
  - 422 `EXCHANGE_RATE_MISSING`: the provider gave no rate for the pair
  - 503 `EXCHANGE_RATES_UNAVAILABLE`: the API is down and nothing is cached yet
- If every amount is already in the target currency, nothing is fetched and `rateDate` is `null`.
- **Booking prices are never converted:** they stay in the platform currency, EGP (PAY-04, A-67). USD is only the internal base of the cached rates.
- **Tests never call the real API.** Build the service with a fake client:
  ```ts
  new ExchangeRatesService(model, fakeClient)
  ```
  or use `Test.createTestingModule(...).overrideProvider(FxRatesClient).useValue(fakeClient)`. See `backend/test/shared/exchange-rates.spec.ts`.
- **Manual check (Team Leader only):** `cd backend && npm run fx:check` calls the real API once. It doesn't print the key and doesn't write to the database.
