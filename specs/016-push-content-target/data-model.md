# Data Model: 016-push-content-target

## `tb_notification` (sửa)

| Trường | Kiểu | Ràng buộc | Ý nghĩa |
|---|---|---|---|
| `tb_notification.bookingCode` | varchar(32) | NULL, mặc định NULL | Mã đơn của chính người nhận; cùng độ dài `tb_booking.bookingCode` |
| `tb_notification.locationId` | int | NULL, mặc định NULL | Địa điểm cần mở |

Không khóa ngoại, không chỉ mục: không truy vấn theo hai cột này. Dòng cũ giữ NULL.

## Nơi ghi

| Loại | Người nhận | `bookingCode` | `locationId` |
|---|---|---|---|
| `BOOKING_CREATED`, `BOOKING_CANCELLED`, `HOLD_EXPIRED`, `PAYMENT_SUCCEEDED`, `NO_SHOW_DECIDED` | khách | có | |
| như trên | Chủ cơ sở | | |
| `BOOKING_CHECKED_IN`, `BOOKING_COMPLETED`, `REFUND_DECIDED`, `REFUND_BANK_INFO_REQUIRED`, `BOOKING_NO_SHOW` | khách | có | |
| `QUESTION_ANSWERED` | người hỏi | | có |
| còn lại | mọi người | | |

## Migration `1798675200000-notification-target`

- `up`: thêm từng cột nếu chưa có, mỗi cột một câu lệnh (chạy lại được khi bị ngắt giữa chừng).
- `down`: bỏ từng cột nếu có. Mất đích điều hướng, không mất thông báo.
