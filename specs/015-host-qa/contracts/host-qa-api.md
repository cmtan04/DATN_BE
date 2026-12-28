# API Contract: 015-host-qa

Lỗi theo dạng hiện có `{ statusCode, message, error }`. Danh sách trả `{ data, meta: { page, limit, total, totalPages } }`; `page` từ 1, `limit` 1–50, mặc định 10.

## Khách

### `GET /location-questions/location/:locationId` (công khai, nhận token nếu có)
Dòng: `{ id, content, answer: string | null, answeredAt: string | null, createdAt, isMine, asker: { fullName: string | null, avatarUrl: string | null } }`, mới nhất trước.
Chỉ gồm câu đã trả lời và không ẩn; có token thì thêm câu chưa trả lời của chính người gọi. `404` khi địa điểm không mở công khai.

### `POST /location-questions` (đăng nhập)
Body `{ locationId, content }`. `201` → dòng như trên.
`400` dữ liệu sai hoặc có thông tin liên hệ · `401` · `403` chủ của địa điểm · `404` · `409` đang có 3 câu chờ trả lời

### `GET /booking/:bookingCode/ticket` (đã có)
Thêm `owner: { fullName: string | null, phoneNumber: string | null } | null` và `contactOpensAt: string`.
`phoneNumber` là `null` khi chưa tới `contactOpensAt`, đã qua giờ trả phòng, hoặc hồ sơ không có số.

### `GET /locations/:id` (đã có)
`owner` bỏ `phoneNumber`.

## Chủ cơ sở (`OWNER`, `cms`)

### `GET /owner/questions`
Tham số `page`, `limit`, `locationId`, `answered=true|false`. Dòng như trên, thêm `locationId`, `locationName`, `isHidden`; bỏ `isMine`. Thêm `unansweredCount` ngoài `data`, đếm mọi câu chưa trả lời và không ẩn.

### `PATCH /owner/questions/:id/answer`
Body `{ answer }`. `200` → dòng sau khi sửa.
`400` · `401` · `403` không phải địa điểm của mình · `404` · `409` câu đã bị ẩn

### Đơn, khách hàng, báo cáo (đã có)
- `guest.email`, `guest.phoneNumber` ở `GET /owner/bookings`, `GET /owner/bookings/:bookingCode`: `null` khi chưa mở. Thêm `contactOpensAt: string | null`, `null` khi đơn không còn mở được.
- `email`, `phoneNumber` ở `GET /owner/customers` và `recentCustomers` của báo cáo: `null` khi không có đơn nào đang mở.
- `search` không còn khớp email hoặc số điện thoại.

## Quản trị viên (`ADMIN`, `cms`)

### `GET /admin/location-questions`
Tham số `page`, `limit`, `search` (nội dung hỏi, đáp, tên địa điểm), `isHidden`. Dòng như của Chủ cơ sở.

### `PATCH /admin/location-questions/:id/visibility`
Body `{ isHidden }`. `200` → dòng sau khi sửa · `400` · `401` · `403` · `404`

## Thông báo mới

| Loại | Người nhận | Đẩy |
|---|---|---|
| `QUESTION_CREATED` | Chủ cơ sở | Không |
| `QUESTION_ANSWERED` | Người hỏi, một lần | Có |
