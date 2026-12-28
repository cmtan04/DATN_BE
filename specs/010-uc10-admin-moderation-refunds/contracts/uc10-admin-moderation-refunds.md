# API Contract — UC-10 (`010-uc10-admin-moderation-refunds`)

> Thay đổi ngày 2026-12-22, [contract 011](../../011-srs-alignment/contracts/srs-alignment-api.md) thắng khi khác nội dung dưới đây: từ chối hoàn tiền (`adminNote` bắt buộc, payment về `PAID`), email và Zalo.

> Thay đổi ngày 2026-12-23, [contract 018](../../018-location-unlock-request/contracts/location-unlock-api.md) thắng khi khác nội dung dưới đây: lưu lý do khóa, hàng đợi yêu cầu mở khóa.

## Endpoints (`@Role(UserRole.ADMIN) @Audience('cms')`)
- `PATCH /admin/locations/:id/status` — `{ isLocked, lockReason? }`; requires `lockReason` when locking (`400`), sets `isActive = false`, notifies owner (`UC-10.1`).
- `POST /services` (now guarded ADMIN+CMS), `POST/PATCH/DELETE /admin/location-types` (`409` duplicate code or in-use) (`UC-10.2`).
- `GET /admin/review-reports`, `PATCH /admin/review-reports/:id` (`RESOLVED`/`DISMISSED`, optional `hideReview` recalculating `averageRating`) (`UC-10.3`).
- `GET /admin/refunds`, `PATCH /admin/refunds/:id` (`COMPLETED`/`REJECTED`, rejects non-`PENDING` `409`, syncs `TBPayment.status = REFUNDED` on `COMPLETED`, notifies customer) (`UC-10.4`).
  - The decision locks the refund row, so concurrent requests get one `200` and `409` for the rest. `adminNote`, `processedBy` and `processedAt` are stored and returned by both endpoints.
