# Contract: Yêu cầu mở khóa tài khoản

Lỗi theo khuôn chung `{ statusCode, error, code, message, errors? }`.

`UnlockRequest` = `{ id, message, status: PENDING | APPROVED | REJECTED, rejectReason, createdAt, decidedAt }`, giống yêu cầu mở khóa địa điểm.

## `POST /auth/sign-in` (đã có, chỉ thêm trường)

Đúng mật khẩu, tài khoản bị khóa:

```json
{
  "statusCode": 401,
  "code": "AUTH_ACCOUNT_BLOCKED",
  "message": "Tài khoản đã bị khóa",
  "lock": {
    "reason": "Đăng nội dung sai sự thật",
    "lockedAt": "2026-12-24T03:00:00.000Z",
    "unlockRequest": null
  }
}
```

Tài khoản chưa xác thực email: cùng lỗi, không có `lock`. `reason`, `lockedAt`, `unlockRequest` có thể là `null`. `unlockRequest` là yêu cầu mới nhất của lần khóa hiện tại. Sai email hoặc mật khẩu: `401 AUTH_INVALID_CREDENTIALS`, không có `lock`.

## `POST /auth/unlock-requests` (công khai, 10 lần/phút)

Body: `{ email, password, message }`; `message` bắt buộc, tối đa 1000.

| HTTP | Code | Khi |
|---|---|---|
| 201 | | `UnlockRequest`, không có token |
| 400 | `COMMON_VALIDATION` | Dữ liệu vào sai |
| 401 | `AUTH_INVALID_CREDENTIALS` | Email không tồn tại hoặc sai mật khẩu |
| 401 | `AUTH_EMAIL_NOT_VERIFIED` | Tài khoản bị khóa, đúng mật khẩu nhưng chưa xác thực email |
| 409 | `UNLOCK_ACCOUNT_NOT_LOCKED` | Tài khoản không bị khóa |
| 409 | `UNLOCK_ALREADY_REQUESTED` | Đã có yêu cầu đang chờ |
| 429 | | Quá giới hạn |

## `GET /admin/account-unlock-requests` (Admin, `cms`)

Query: `page`, `limit`, `status`, `search` (họ tên hoặc email). Đang chờ: cũ trước; còn lại: mới trước.

```json
{
  "data": [{
    "id": 1, "message": "...", "status": "PENDING", "rejectReason": null,
    "createdAt": "...", "decidedAt": null,
    "user": {
      "id": 7, "fullName": "...", "email": "...", "phoneNumber": "...",
      "userRole": 2, "status": 2, "lockReason": "...", "lockedAt": "..."
    }
  }],
  "meta": { "page": 1, "limit": 10, "total": 1, "totalPages": 1 },
  "pendingCount": 1
}
```

## `PATCH /admin/account-unlock-requests/:id/reject` (Admin, `cms`)

Body: `{ reason }`, bắt buộc, tối đa 500. Trả `200 UnlockRequest`; `404 UNLOCK_NOT_FOUND`; `409 UNLOCK_ALREADY_DECIDED`.

## `PATCH /admin/users/:id/status` (đã có)

- `reason` **bắt buộc khi `status = 2` (khóa)**, tối đa 500; thiếu trả `400` có `errors` cho `reason`. Thay đổi phá vỡ với CMS hiện tại khi bỏ trống lý do (C-01).
- Mở khóa (`status = 0`) chấp nhận yêu cầu đang chờ và gửi email.
- Gửi lại trạng thái hiện tại: `200`, không thông báo.

## Thông báo mới

`ACCOUNT_UNLOCK_REQUESTED`, chỉ `cms`, gửi mọi Quản trị viên đang hoạt động. `eventKey`: `account-unlock-request:<id>:created`.
