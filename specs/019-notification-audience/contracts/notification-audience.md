# Contract: phía của thông báo

Phía lấy từ `aud` của token (`client` hoặc `cms`). Không có tham số mới.

| Giao diện | Thay đổi |
|---|---|
| `GET /notifications/me` | Chỉ trả, phân trang và đếm thông báo của phía đang đăng nhập và thông báo chung |
| `SSE /notifications/stream/:userId` | Chỉ gửi thông báo như trên |
| `PATCH /notifications/:id/read` | 404 nếu thông báo thuộc phía kia; 403 nếu của người khác, như cũ |
| FCM | Không gửi thông báo có `audience` là `cms` |

Phản hồi thông báo thêm một trường, luôn có mặt:

```json
{ "audience": "client" }
```

Giá trị: `client`, `cms`, hoặc `null` (cả hai). Dữ liệu FCM không thêm trường.

## Client

- `cms-datn`, `fe-datn`, `mobile-app`: không cần sửa.
- `OWNER_PAYOUT`, `BANK_ACCOUNT_CHANGED`, `LOCATION_UNLOCK_REJECTED` không còn được đẩy.
