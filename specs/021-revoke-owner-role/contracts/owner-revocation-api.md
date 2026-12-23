# Contract: Gỡ vai trò Chủ cơ sở

Cả hai API cần token Quản trị viên, audience `cms`. Sai vai trò hoặc audience: `403`. Không có token: `401`.

## GET /admin/owners/:userId/revocation

Xem trước, không thay đổi gì.

`200`:

```json
{
  "canRevoke": false,
  "openBookings": 2,
  "processingPayouts": { "count": 0, "amount": 0 },
  "payablePayouts": { "count": 1, "amount": 150000 },
  "payoutsWithoutAccount": { "count": 0, "amount": 0 },
  "activeLocations": 3
}
```

- `openBookings`, `processingPayouts`, `payablePayouts` khác 0 thì chặn.
- `payoutsWithoutAccount`: còn nợ nhưng chưa có tài khoản nhận tiền; không chặn, CMS phải nêu trước khi xác nhận.
- `activeLocations`: số địa điểm đang bật sẽ bị ẩn.

`404`: không có tài khoản. `400`: tài khoản không phải Chủ cơ sở.

## POST /admin/owners/:userId/revoke

```json
{ "reason": "Cung cấp thông tin sai" }
```

`200`:

```json
{ "id": 12, "userRole": 2, "hiddenLocations": 3 }
```

| Mã | Khi |
|---|---|
| `400` | lý do trống hoặc quá 500 ký tự; tài khoản không phải Chủ cơ sở, kể cả vừa bị người khác gỡ |
| `404` | không có tài khoản |
| `409` | còn việc dở dang; thân có `message` và `blockers` cùng cấu trúc với bản xem trước |

## Ảnh hưởng tới API có sẵn

- `POST /users/me/owner-request`: nhận hồ sơ mới của người đã bị gỡ.
- `GET /admin/owners`: người đã bị gỡ và chưa đăng ký lại không nằm trong danh sách; họ ở `GET /admin/users` với vai trò Khách hàng. `application` là hồ sơ mới nhất nên không trả ra `REVOKED`; lý do gỡ chỉ được lưu trong cơ sở dữ liệu.
- `POST /owner/location`, `PATCH /owner/location/:id`: `403` khi vai trò vừa bị gỡ trong lúc xử lý.
- API công khai về địa điểm: ẩn địa điểm của tài khoản không phải Chủ cơ sở.
