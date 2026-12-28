# API Contract: Đóng đơn

Mọi lỗi theo dạng hiện có `{ statusCode, message, error }`. Thời gian là ISO 8601 UTC.

## Quản trị viên (role Admin, audience `cms`)

### `GET /admin/bookings`

Query: `page`, `limit` (tối đa 100), `search` (mã đơn hoặc email khách), `status` (0–6), `noShowState`, `locationId`.

Mỗi dòng: `id`, `bookingCode`, `status`, `noShowState`, `noShowAt`, `noShowReportedByOwner`, `arrivalNote`, `cancelReason`, `cancelledByAdmin`, `startDate`, `endDate`, `startTime`, `endTime`, `totalAmount`, `depositAmount` (đã trả, 0 nếu chưa), `location {id, name}`, `guest {id, fullName, email, phone}`, `owner {id, fullName, reportedNoShowCount, finishedCount}`. Kèm `meta {page, limit, total, totalPages, disputedCount}`; `disputedCount` tính trên toàn hệ thống, không theo bộ lọc.

### `POST /admin/bookings/:id/cancel` → 200

Body `{ reason }`, 1–500 ký tự. Trả `{ bookingCode, bookingStatus: 3, refundAmount, refundRequestId }`.
404 không có đơn; 409 trạng thái không cho phép. Vẫn trả 200 khi chưa đóng được liên kết payOS.

### `/admin/refunds/:id` (đổi)

Từ chối khoản hoàn của đơn do Quản trị viên hủy: 409. `cancel-bank-update` khi khách chưa khai tài khoản: 409. `manual-release` khi khách chưa khai tài khoản: về `NEEDS_BANK_INFO`.

### `POST /admin/bookings/:id/no-show-decision` → 200

Body `{ guestStayed: boolean, note }`, `note` 1–500 ký tự. Trả `{ id, status, noShowState }`.
404 không có đơn; 409 đơn không đang tranh chấp.

### `GET /admin/locations/:id/upcoming-bookings`

Trả `{ count, paidCount, depositTotal }`: đơn chưa nhận phòng (trạng thái 0, 1, 2) chưa qua giờ trả phòng.

### `PATCH /admin/locations/:id/status` (mở rộng)

Body thêm `cancelBookings?: boolean`, mặc định `false`, chỉ có nghĩa khi `isLocked = true`. `lockReason` bắt buộc khi khóa, là lý do hủy. Chỉ hủy đúng tập đơn của `upcoming-bookings`. Chỉ khi hủy, phản hồi thêm `bookings: { cancelled, failed: number[], remaining }`. Đơn khách vừa nhận phòng trong lúc hủy được bỏ qua, không tính là lỗi.

### `GET /admin/payouts`, `GET /admin/payouts/:id` (mở rộng)

Mỗi dòng thêm `source: 'CANCELLATION' | 'NO_SHOW'`, `guestReplied` (chỉ khi `NO_SHOW`), `ownerReportedNoShowCount`, `ownerFinishedCount`. Tử số là mọi đơn có `noShowBy`, kể cả báo cáo đã bị bác; mẫu số là đơn hoàn tất, đơn khách không đến và đơn bị hủy sau khi đã báo. `GET /admin/bookings` dùng cùng định nghĩa.
Xem trước duyệt toàn bộ: khoản `NO_SHOW` nằm trong `skipped` với `reason: 'NO_SHOW_REVIEW'`.

## Chủ cơ sở (role Owner, audience `cms`)

### `POST /owner/bookings/:bookingCode/no-show` → 200

Không có body. Trả `{ bookingCode, status: 6, noShowState: 'WAITING_GUEST', guestDeadline }`.
404 không có đơn hoặc không thuộc cơ sở của mình; 409 sai trạng thái, chưa qua giờ trả phòng hoặc đã quá 24 giờ.

Danh sách và chi tiết đơn thêm `noShowState`, `noShowAt`, `canReportNoShow`, `cancelReason`, `cancelledByAdmin`; `statusCounts` thêm `no_show`. `cancelReason` chỉ có khi Quản trị viên hủy. Không trả `arrivalNote`. `statusCounts` ở trang tổng quan của Chủ cơ sở cũng thêm `no_show`. Phần chia từ khách không đến nằm trong `cancellationRevenue` của báo cáo.

## Khách hàng (chủ đơn)

### `POST /booking/:bookingCode/arrival-claim` → 200

Body `{ note }`, 1–500 ký tự. Trả `{ bookingCode, status: 6, noShowState: 'DISPUTED' }`.
404 không phải đơn của mình; 409 không còn ở bước chờ phản hồi.

### `GET /booking/me` (mở rộng)

Mỗi đơn thêm `noShowState`, `guestDeadline`, `canClaimArrival`, `cancelledByAdmin`, `cancelReason`. `summary` thêm `noShowCount`. Lọc `status` nhận thêm 6.

### `POST /transactions/cancel-booking` (đổi)

409 khi đơn đã qua giờ trả phòng. Đường dẫn và body giữ nguyên.

## Thông báo mới

| Loại | Người nhận | Kênh |
|---|---|---|
| `BOOKING_NO_SHOW` | Khách | Ứng dụng, đẩy; thêm email khi do Chủ cơ sở báo |
| `NO_SHOW_DISPUTED` | Quản trị viên | Ứng dụng |
| `NO_SHOW_DECIDED` | Khách, Chủ cơ sở | Ứng dụng, đẩy |

Quản trị viên hủy: khách nhận `REFUND_BANK_INFO_REQUIRED` (đơn đã trả cọc) hoặc `BOOKING_CANCELLED`, kèm email; Chủ cơ sở nhận `BOOKING_CANCELLED`.
