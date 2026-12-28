# Data Model: 019-notification-audience

## `tb_notification` (sửa)

| Trường | Kiểu | Ràng buộc | Ý nghĩa |
|---|---|---|---|
| `tb_notification.audience` | varchar(8) | NULL, mặc định NULL; `client` hoặc `cms` | Phía được xem; NULL là cả hai |

Không thêm chỉ mục: `IDX_NOTIFICATION_USER_CREATED` và `IDX_NOTIFICATION_USER_READ` đã thu hẹp theo người nhận.

Điều kiện đọc: `userId = ? AND (audience = <aud của phiên> OR audience IS NULL)`.

## Nơi ghi

| Loại | Người nhận | `audience` |
|---|---|---|
| `BOOKING_CREATED`, `BOOKING_CANCELLED`, `HOLD_EXPIRED`, `PAYMENT_SUCCEEDED`, `NO_SHOW_DECIDED` | người đặt | `client` |
| như trên | Chủ cơ sở | `cms` |
| `BOOKING_CHECKED_IN`, `BOOKING_COMPLETED`, `BOOKING_NO_SHOW`, `REFUND_DECIDED`, `REFUND_BANK_INFO_REQUIRED` | người đặt | `client` |
| `QUESTION_ANSWERED`, `REVIEW_REPLIED` | người viết | `client` |
| `OWNER_APPLICATION_DECIDED` | người nộp hồ sơ | `client` |
| `QUESTION_CREATED`, `REVIEW_CREATED`, `OWNER_PAYOUT`, `BANK_ACCOUNT_CHANGED`, `LOCATION_UNLOCK_REJECTED` | Chủ cơ sở | `cms` |
| `GENERAL`, khóa hoặc mở khóa địa điểm | Chủ cơ sở | `cms` |
| `OWNER_APPLICATION_SUBMITTED`, `REFUND_REQUESTED`, `TRANSFER_ALERT`, `NO_SHOW_DISPUTED`, `REVIEW_REPORTED`, `LOCATION_UNLOCK_REQUESTED`, `BANK_ACCOUNT_CHANGED` | Quản trị viên | `cms` |
| `GENERAL`, thanh toán cần đối soát | Quản trị viên | `cms` |
| `GENERAL`, trạng thái tài khoản | người bị đổi | NULL |

## Migration `1798848000000-notification-audience`

`up`:

1. Thêm cột nếu chưa có.
2. Cập nhật các dòng `audience IS NULL`, mỗi luật một câu lệnh, luôn đặt `updatedAt = updatedAt` để giữ thời gian:

| # | Điều kiện | `audience` |
|---|---|---|
| 1a | `type` là `BOOKING_CHECKED_IN`, `BOOKING_COMPLETED`, `BOOKING_NO_SHOW`, `REFUND_DECIDED`, `REFUND_BANK_INFO_REQUIRED`, `QUESTION_ANSWERED`, `REVIEW_REPLIED`, `OWNER_APPLICATION_DECIDED` | `client` |
| 1b | `type` là `QUESTION_CREATED`, `REVIEW_CREATED`, `REVIEW_REPORTED`, `OWNER_PAYOUT`, `BANK_ACCOUNT_CHANGED`, `LOCATION_UNLOCK_REQUESTED`, `LOCATION_UNLOCK_REJECTED`, `OWNER_APPLICATION_SUBMITTED`, `REFUND_REQUESTED`, `TRANSFER_ALERT`, `NO_SHOW_DISPUTED` | `cms` |
| 2 | `GENERAL` và `eventKey` dạng `location-lock:%` hoặc `payment:%:reconcile:%` | `cms` |
| 2b | `GENERAL` và `eventKey` dạng `refund:%` (kết quả hoàn tiền của phiên bản cũ) | `client` |
| 3 | `PAYMENT_SUCCEEDED` và `eventKey` dạng `payment:%:succeeded:owner` | `cms` |
| 4 | `PAYMENT_SUCCEEDED` và `eventKey` dạng `payment:%:succeeded` | `client` |
| 5 | Tiêu đề cố định "Lịch cơ sở đã thay đổi" và loại `BOOKING_CREATED`, `BOOKING_CANCELLED`, `HOLD_EXPIRED` | `cms` |
| 6 | `bookingCode` có giá trị | `client` |
| 7 | `eventKey` dạng `booking:<id>:%`, đơn còn dòng (kể cả đã xóa mềm) | người nhận là người đặt thì `client`, không thì `cms` |

3. Còn lại giữ NULL. Năm loại dùng chung và `GENERAL` không bao giờ được xếp chỉ theo `type`.

Dùng SQL trực tiếp, vì `update()` của TypeORM tự đổi `updatedAt`.

`down`: bỏ cột nếu có. Mất cách xếp phía, không mất thông báo.
