# API Contract — UC-06 (`006-uc06-reviews-and-reports`)

## Schema & Enum Additions
- `NotificationType.REVIEW_CREATED`, `NotificationType.REVIEW_REPORTED` (`src/assets/enum/notification.enum.ts`)
- Migration `1797811200000-uc06-review-report-and-replied-at.ts`:
  - Adds nullable `repliedAt DATETIME NULL` on `tb_location_review`.
  - Creates `tb_review_report` (`id`, `reviewId`, `reporterId`, `reason`, `status` [`PENDING`/`RESOLVED`/`DISMISSED`], `resolvedNote`, timestamps) with unique index `UQ_review_report_review_reporter` (`reviewId`, `reporterId`).

## Endpoints

### 1. `POST /location-reviews` (`UC-06.1`)
- **Auth**: Bearer JWT (booking owner).
- **Rules**: Rejects missing booking (`404`), non-owner (`403`), non-`COMPLETED` (`400`), self-review where `location.ownerId === userId` (`403`), duplicate booking review (`409`). Recalculates `averageRating` and stages `REVIEW_CREATED` notification for `location.ownerId`.

### 2. `GET /location-reviews/location/:locationId` (`UC-06.2`)
- **Auth**: Public.
- **Query**: `page` (`1`), `limit` (`10`, max `50`), optional `rating` (`1`–`5`), optional `hasReply` (`true`/`false`).
- **Response (`200 OK`)**: `{ items: [...with repliedAt], total, page, limit, averageRating, ratingBreakdown: { 1, 2, 3, 4, 5 } }`.
- `ratingBreakdown` counts ALL visible reviews of `locationId` (independent of `rating`/`hasReply` filter).

### 3. `POST /location-reviews/:id/report` (`UC-06.3`)
- **Auth**: Bearer JWT.
- **Request**: `{ reason: string }` (trimmed, non-empty, max 500).
- **Rules**: Rejects missing review (`404`) and duplicate report by same user (`409`). Saves `TBReviewReport` (`PENDING`) and stages `REVIEW_REPORTED` notification to all active `ADMIN` users.

### 4. `PATCH /location-reviews/:id/reply` (`UC-06.4`)
- **Auth**: Bearer JWT (`role = OWNER`, `aud = "cms"`), location owner only.
- **Rules**: Persists `ownerReply` and sets `repliedAt = new Date()`; stages `REVIEW_REPLIED` on first reply.
