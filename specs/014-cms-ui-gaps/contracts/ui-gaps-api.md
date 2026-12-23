# API Contract: 014-cms-ui-gaps

Lỗi theo dạng hiện có `{ statusCode, message, error }`.

## Tiện ích

### `GET /services` (công khai)
`200` → `[{ id, name, icon: string | null, isActive }]`, gồm cả mục đã tắt.

### `POST /services` (`ADMIN`, `cms`)
Body `{ name, icon? }`. `201` → như một dòng ở trên. `409` tên đã có, kể cả mục đã tắt.

### `PATCH /services/:id` (`ADMIN`, `cms`)
Body `{ name?, icon?, isActive? }`, cần ít nhất một trường. `200` → mục sau khi sửa.
`400` dữ liệu sai hoặc rỗng · `401` · `403` · `404` · `409` trùng tên

### `DELETE /services/:id` (`ADMIN`, `cms`)
`200` → `{ deleted: true, id }` · `401` · `403` · `404` · `409` đang được địa điểm dùng

## Loại hình

- `GET /locations/location-types`: mỗi dòng thêm `isActive`, gồm cả mục đã tắt.
- `PATCH /admin/location-types/:id`: nhận thêm `isActive`.
- `POST /admin/location-types`: không đổi, mục mới đang bật.

## Địa điểm

- `POST /owner/location`, `PATCH /owner/location/:id`: `400` khi gắn tiện ích đã tắt mà địa điểm chưa dùng, hoặc chọn loại hình đã tắt khác loại hiện tại.
- `GET /owner/location`, `GET /admin/locations`: thêm `status=active|hidden|locked`, giá trị khác trả `400`.
- `GET /admin/locations`: mỗi dòng thêm `createdAt`, `quantity`, `hourlyPrice`, `nightlyPrice`, `minHours`, `bufferMinutes`; `address` thêm `province`, `district`, `country`.
- `GET /locations`, `GET /locations/:id`, `GET /locations/:id/related`, hai danh sách quản lý: thêm `reviewCount: number`.
- `GET /locations/:id`: `services` không còn tiện ích đã tắt. `GET /locations?serviceIds=`: tiện ích đã tắt không khớp địa điểm nào.

## Hoàn tiền

### `GET /admin/refunds`
Tham số thêm `search`, `sortBy=date|amount` (mặc định `date`; `amount` là số tiền hoàn), `sortOrder=ASC|DESC` (mặc định `DESC`).
`search` tìm trong mã đơn, tên và email khách, tên địa điểm, tên ngân hàng, số tài khoản.
Mỗi dòng thêm `locationName: string | null`, `cancelledAt: string | null`, `checkInAt: string | null`.

## Người dùng

`GET /admin/users`: thêm `sortOrder=ASC|DESC` theo ngày tham gia, mặc định `DESC`.

## Việc cho client

- **CMS**: phân trang và tìm hoàn tiền qua API; gửi `sortOrder` ở người dùng; bỏ lựa chọn "Chờ duyệt", thêm "Bị khóa"; bỏ nút tạo tiện ích của Chủ cơ sở; chỉ cho chọn mục đang bật.
- **Web, mobile**: lọc loại hình có `isActive = false` khỏi danh sách chọn.
