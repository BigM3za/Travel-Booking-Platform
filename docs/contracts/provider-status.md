# Contract: isActive on Airline and Hotel (provider deactivation)

| | |
|---|---|
| **Status** | Draft by Member 1 (2026-10-30). To be confirmed by **Member 2 (owner)** with **Members 3 and 5** by Tue 3 Nov (work plan v2 §4). |
| **Requirements** | ACC-15, FLT-11, HTL-11, GEN-01, GEN-07, A-09, A-19 |
| **Fields** | `Airline.isActive` (Member 3), `Hotel.isActive` (Member 5); boolean, default `true` |

## 1. Endpoints (Member 2, confirmed 2026-10-30)
- `PATCH /api/admin/providers/:type/:id/deactivate`
- `PATCH /api/admin/providers/:type/:id/reactivate`

`:type` is `airline` or `hotel`. Both are admin only. Both write an audit entry (PROVIDER_DEACTIVATED or PROVIDER_REACTIVATED) and notify every moderator assigned to the provider (`users` index on `moderatorAssignment`).

## 2. Who writes the field
Member 2 doesn't write another member's collection directly. The owners export a small method, and Member 2 calls it:
```ts
// flights module (Member 3)
AirlinesService.setActive(airlineId: string, isActive: boolean): Promise<AirlineDocument>; // 404 if missing
// hotels module (Member 5)
HotelsService.setActive(hotelId: string, isActive: boolean): Promise<HotelDocument>;       // 404 if missing
```

## 3. What `isActive: false` means
| Area | Behaviour | Owner |
|---|---|---|
| Search and details for the public | Excluded from flight search (FLT-11) and hotel search (HTL-11, ITN-25, ITN-26) | Members 3, 5 |
| New holds | Refused with 409 "provider is not available" | Members 4, 6 |
| Existing PENDING_PAYMENT bookings | Payment is refused; they expire normally (A-09) | Member 6 |
| CONFIRMED bookings | Stay valid. They can still be viewed, cancelled under the policy, and completed | Members 4, 6 |
| Moderator | Can still log in and see their provider and its bookings (A-19) | Member 2 |
| Admin views | Still listed, showing `isActive` | Members 2, 3, 5 |

Reactivation sets `isActive: true`, and everything becomes visible and bookable again. No other data changes.

## 4. To confirm
- [ ] Member 2: endpoint behaviour, audit and notifications
- [ ] Member 3: `AirlinesService.setActive`, and filtering on `isActive` in search
- [ ] Member 5: `HotelsService.setActive`, and filtering on `isActive` in search
