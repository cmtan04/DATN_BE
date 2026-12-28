# Contract: đánh dấu tất cả là đã đọc

## PATCH /notifications/read-all

- Cần phiên đăng nhập. Không body, không tham số. Người dùng và phía lấy từ token (`sub`, `aud`).
- Áp dụng cho mọi thông báo chưa đọc của phía đang đăng nhập và thông báo chung, kể cả trang chưa tải.

| Mã | Khi nào | Nội dung |
|---|---|---|
| 200 | Thành công, kể cả khi không còn gì để đánh dấu | `{ "updated": 12 }` |
| 401 | Thiếu phiên hoặc phiên không hợp lệ | như các API khác |

`updated` là số thông báo vừa đổi từ chưa đọc sang đã đọc. Gọi lại ngay trả `0`.

## Client

Sau khi thành công, tải lại `GET /notifications/me?includeUnreadCount=true`. `PATCH /notifications/:id/read` không đổi.
