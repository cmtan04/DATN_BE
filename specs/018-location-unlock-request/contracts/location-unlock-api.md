# Contract: Yêu cầu mở khóa địa điểm

Mọi API cần token audience `cms`. Sai vai trò: `403`. Id sai kiểu: `400`.

## `GET /owner/location/:id` (OWNER) và `GET /admin/locations/:id` (ADMIN)

`200`: mọi trường của `GET /locations/:id`, thêm:

```json
{
  "lockReason": "Ảnh không đúng thực tế",
  "lockedAt": "2026-12-23T03:00:00.000Z",
  "unlockRequest": {
    "id": 5,
    "message": "Tôi đã thay ảnh mới",
    "status": "REJECTED",
    "rejectReason": "Vẫn còn ảnh cũ",
    "createdAt": "2026-12-23T04:00:00.000Z",
    "decidedAt": "2026-12-23T05:00:00.000Z"
  }
}
```

Khác với API công khai để có thể gửi lại qua `PATCH`:

- `services[]` thêm `serviceId`, và gồm cả dịch vụ đang tắt ở địa điểm này (`isActive: false`). Dịch vụ bị ngừng toàn hệ thống không có trong danh sách; `PATCH` tự giữ chúng.
- `address` thêm `province`, `district`, `country`.
- `media[].type` luôn là `image` hoặc `video` chữ thường.

`lockReason`, `lockedAt`, `unlockRequest` là `null` khi địa điểm không bị khóa. `unlockRequest` là yêu cầu mới nhất của lần khóa hiện tại, `null` nếu chưa gửi. `isFavourite` luôn `false`. `404`: không có địa điểm. `403`: chủ cơ sở xem địa điểm của người khác.

## `POST /owner/location/:id/unlock-requests` (OWNER)

Body `{ "message": "..." }`: bắt buộc, 1–1000 ký tự sau khi bỏ khoảng trắng đầu cuối.

`201`: đối tượng như `unlockRequest` ở trên. `400`: lời nhắn sai. `403`: không phải của mình. `404`: không có. `409`: địa điểm không bị khóa, hoặc đang có yêu cầu chờ.

## `GET /admin/location-unlock-requests` (ADMIN)

Query: `status=PENDING|APPROVED|REJECTED`, `search` (tên địa điểm, tên hoặc email chủ cơ sở), `page` (mặc định 1), `limit` (mặc định 10, tối đa 50).

`PENDING`: gửi trước xếp trước. Các trường hợp khác: mới nhất trước.

```json
{
  "data": [
    {
      "id": 5,
      "message": "...",
      "status": "PENDING",
      "rejectReason": null,
      "createdAt": "...",
      "decidedAt": null,
      "location": { "id": 1, "name": "...", "isLocked": true, "lockReason": "...", "lockedAt": "..." },
      "owner": { "id": 9, "fullName": "...", "email": "...", "phoneNumber": "..." }
    }
  ],
  "meta": { "page": 1, "limit": 10, "total": 1, "totalPages": 1 },
  "pendingCount": 1
}
```

`pendingCount` không theo bộ lọc. `location.lockReason` là của lần khóa hiện tại, `null` khi địa điểm đã mở.

## `PATCH /admin/location-unlock-requests/:id/reject` (ADMIN)

Body `{ "reason": "..." }`: bắt buộc, 1–500 ký tự.

`200`: đối tượng như `unlockRequest`. `400`: thiếu lý do. `404`: không có yêu cầu. `409`: yêu cầu đã được xử lý.

## `PATCH /admin/locations/:id/status` (đang có)

Giữ nguyên body và kết quả. Thêm: khóa thì lưu lý do; mở khóa thì chấp nhận yêu cầu đang chờ. Trạng thái không đổi thì không gửi thông báo.

## `media` của `POST /owner/location` và `PATCH /owner/location/:id`

Thêm quy tắc khi có gửi `media`: ít nhất 1 `image`, tối đa 1 `video`; sai thì `400`. `thumbnailMedia` ở mọi danh sách không còn là video.

## `PATCH /owner/location/:id` (đang có)

Kết quả là bản ghi địa điểm nên có thêm `lockReason`, `lockedAt`; chỉ chủ cơ sở nhận được.

## Thông báo

| `type` | Người nhận | Khi nào |
|---|---|---|
| `LOCATION_UNLOCK_REQUESTED` | Quản trị viên đang hoạt động | Có yêu cầu mới |
| `LOCATION_UNLOCK_REJECTED` | Chủ cơ sở, chỉ trên CMS, không đẩy ([019](../../019-notification-audience/contracts/notification-audience.md)) | Yêu cầu bị từ chối, có lý do |
| `GENERAL` (đang có) | Chủ cơ sở | Khóa, mở khóa |
