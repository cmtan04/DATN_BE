# Data Model: 023-account-unlock-request

## TBUserDefault (`tb_user_default`) - thêm cột

| Field | Type | Rule |
|---|---|---|
| `lockReason` | `varchar(500)` NULL | Ghi khi chuyển sang `BLOCKED`; giữ giá trị đầu khi khóa lại, nếu đang trống thì ghi lý do vừa nhập; NULL khi rời `BLOCKED` |
| `lockedAt` | `timestamp(6)` NULL | Ghi khi chuyển sang `BLOCKED`; NULL khi rời `BLOCKED`; tài khoản khóa từ trước để NULL |

## TBAccountUnlockRequest (`tb_account_unlock_request`) - mới

| Field | Type | Rule |
|---|---|---|
| `id`, `createdAt`, `updatedAt`, `deletedAt` | `BaseEntity` | `createdAt` do ứng dụng ghi (R5) |
| `userId` | `int` NOT NULL | Tài khoản gửi |
| `message` | `varchar(1000)` NOT NULL | Cắt khoảng trắng, không rỗng, tối đa 1000 |
| `status` | `varchar(20)` NOT NULL, mặc định `PENDING` | `PENDING`, `APPROVED`, `REJECTED` |
| `rejectReason` | `varchar(500)` NULL | Bắt buộc khi `REJECTED`, tối đa 500 |
| `decidedBy` | `int` NULL | Quản trị viên xử lý |
| `decidedAt` | `timestamp(6)` NULL | Thời điểm xử lý |

Chỉ mục: `idx_account_unlock_request_user (userId, status)`, `idx_account_unlock_request_status (status, createdAt)`.

Ràng buộc: tối đa một `PENDING` mỗi `userId`, giữ bằng khóa dòng tài khoản (R4).

## Chuyển trạng thái

| Sự kiện | Yêu cầu đang chờ | Email |
|---|---|---|
| Tài khoản `BLOCKED` → `ACTIVE` | `APPROVED` | Có, nếu có yêu cầu |
| Quản trị viên từ chối | `REJECTED` + lý do nhập | Có |
| Tài khoản `BLOCKED` → `INACTIVE` | `REJECTED` + "Tài khoản đã bị ngừng hoạt động" | Có, nếu có yêu cầu |

`APPROVED` và `REJECTED` là trạng thái cuối.
