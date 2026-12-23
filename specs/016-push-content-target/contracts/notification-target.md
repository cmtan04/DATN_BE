# Contract: đích điều hướng của thông báo

## Phản hồi thông báo

Áp dụng cho danh sách thông báo, luồng SSE và phản hồi đánh dấu đã đọc. Chỉ thêm trường:

```json
{ "bookingCode": "ABC123", "locationId": null }
```

Cả hai luôn có mặt; `null` khi không có.

## Thông điệp FCM

```json
{
  "notification": { "title": "Thanh toán thành công", "body": "Đặt phòng của bạn đã được xác nhận." },
  "android": { "priority": "high", "notification": { "channelId": "default" } },
  "data": { "notificationId": "77", "type": "PAYMENT_SUCCEEDED", "bookingCode": "ABC123" }
}
```

- Giá trị trong `data` luôn là chuỗi, kể cả `locationId`.
- `bookingCode`, `locationId` vắng mặt khi trống.
- `BANK_ACCOUNT_CHANGED`, `OWNER_PAYOUT` và mọi thông báo phía CMS không còn được đẩy, xem [019](../../019-notification-audience/contracts/notification-audience.md).
- `body` dài tối đa 500 ký tự.

## Client

- `mobile-app`: `PAYMENT_SUCCEEDED` có mã → vé; loại khác có mã → chi tiết đơn; `QUESTION_ANSWERED`, `REVIEW_REPLIED` có `locationId` → trang địa điểm; còn lại → danh sách thông báo hoặc màn đang có.
- `cms-datn`, `fe-datn`: không cần sửa.
- Bản mobile cũ: vẫn chạy, vì chỉ thêm trường.
