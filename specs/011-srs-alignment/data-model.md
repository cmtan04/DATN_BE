# Data Model: 011-srs-alignment

## `tb_owner_bank_account` (mới)

| Field | Type | Ràng buộc |
|---|---|---|
| `ownerId` | int | NOT NULL, `UNIQUE` |
| `bankBin` | varchar(6) | NOT NULL, thuộc bảng mã VietQR của hệ thống |
| `accountNumber` | varchar(19) | NOT NULL, `^[0-9A-Za-z]{6,19}$` |
| `accountHolder` | varchar(100) | NOT NULL, không rỗng, lưu chữ hoa |
| `changedAt` | datetime | NOT NULL, do ứng dụng ghi |
| cột chung | | `id`, `createdAt`, `updatedAt`, `deletedAt` |

`bankName` suy từ `bankBin` khi trả về, không lưu.

## `tb_owner_payout` (mới)

| Field | Type | Ràng buộc |
|---|---|---|
| `bookingId` | int | NOT NULL, `UNIQUE` |
| `ownerId` | int | NOT NULL, chép lúc hủy; index `(ownerId, status)` |
| `amount` | int | NOT NULL, > 0 |
| `status` | varchar(20) | `PENDING` \| `PROCESSING` \| `PAID`; index `(status, createdAt)` |
| `claimVersion` | int | NOT NULL, mặc định 0, chỉ tăng |
| `claimedBy` | int | NULL khi `PENDING` |
| `claimedAt` | datetime | NULL khi `PENDING` |
| `bankBin` | varchar(6) | bản sao; NULL khi `PENDING` |
| `accountNumber` | varchar(19) | bản sao; NULL khi `PENDING` |
| `accountHolder` | varchar(100) | bản sao; NULL khi `PENDING` |
| `transferReference` | varchar(100) | bắt buộc khi `PAID`, `UNIQUE` |
| `paidBy` | int | bắt buộc khi `PAID` |
| `paidAt` | datetime | bắt buộc khi `PAID` |
| `history` | json | NOT NULL, khởi tạo `[]` khi tạo khoản, chỉ nối thêm; mỗi mục `{ action, claimVersion, adminId, at, bankBin, accountNumber, accountHolder, reason }` |
| cột chung | | `createdAt` do ứng dụng ghi, bằng thời điểm hủy |

### Chuyển trạng thái

```text
PENDING --claim: tài khoản tồn tại; chép tài khoản; claimVersion+1; ghi history--> PROCESSING
PROCESSING --release: đúng claimVersion, đúng người, có lý do, notTransferred = true; ghi history; xóa bản sao--> PENDING
PROCESSING --confirm: đúng claimVersion, đúng người, có mã giao dịch; ghi history--> PAID (cuối)
```

"Đúng người" là `claimedBy`, hoặc bất kỳ Quản trị viên nào khi `claimedBy` không còn `ACTIVE`.

## `tb_booking` (sửa)

- `cancelledAt` datetime NULL: ghi ở mọi đường chuyển sang `CANCELLED`: khách hủy, hết hạn giữ chỗ, webhook báo thanh toán thất bại. Đơn cũ để NULL.

## Dữ liệu cũ

- `tb_payment.status`: `REFUND_PENDING` → `PAID` khi yêu cầu hoàn tiền mới nhất của payment đó là `REJECTED`. Bước `down` không đảo lại thay đổi này.

## Enum

- `PayoutStatus`: `PENDING`, `PROCESSING`, `PAID`.
- `NotificationType` thêm: `BOOKING_CHECKED_IN`, `BOOKING_COMPLETED`, `REFUND_DECIDED`, `OWNER_PAYOUT`, `BANK_ACCOUNT_CHANGED`. Từ [019](../019-notification-audience/contracts/notification-audience.md), `OWNER_PAYOUT` và `BANK_ACCOUNT_CHANGED` chỉ hiện trên CMS và không được đẩy; ba loại còn lại vẫn gửi push.
