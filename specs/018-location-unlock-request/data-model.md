# Data Model: 018-location-unlock-request

## `tb_location` (thêm cột)

| Cột | Kiểu | Ghi chú |
|---|---|---|
| `lockReason` | `varchar(500) NULL` | Lý do của lần khóa hiện tại; NULL khi không khóa hoặc khóa từ trước tính năng |
| `lockedAt` | `timestamp(6) NULL` | Thời điểm khóa; NULL như trên |

## `tb_location_unlock_request` (mới)

| Cột | Kiểu | Ghi chú |
|---|---|---|
| `id`, `createdAt`, `updatedAt`, `deletedAt` | `BaseEntity` | |
| `locationId` | `int NOT NULL` | |
| `ownerId` | `int NOT NULL` | Người gửi, nhận thông báo kết quả |
| `message` | `varchar(1000) NOT NULL` | |
| `status` | `varchar(20) NOT NULL DEFAULT 'PENDING'` | `PENDING`, `APPROVED`, `REJECTED` |
| `rejectReason` | `varchar(500) NULL` | Chỉ có khi `REJECTED` |
| `decidedBy` | `int NULL` | Quản trị viên xử lý |
| `decidedAt` | `timestamp(6) NULL` | |

Chỉ mục: `idx_location_unlock_request_location (locationId, status)`, `idx_location_unlock_request_status (status, createdAt)`.

## Chuyển trạng thái

```text
(không có) --chủ cơ sở gửi, địa điểm đang khóa--> PENDING
PENDING --Quản trị viên mở khóa địa điểm--> APPROVED
PENDING --Quản trị viên từ chối kèm lý do--> REJECTED
```

`APPROVED`, `REJECTED` là trạng thái cuối. Gửi lại tạo dòng mới.

## Migration

`1798761600000-location-unlock-request.ts`. `up`: thêm hai cột nếu chưa có, `CREATE TABLE IF NOT EXISTS`. `down`: bỏ bảng và hai cột (mất lý do khóa và lịch sử yêu cầu, không mất trạng thái khóa). Chạy lại được khi đứt giữa chừng. Không chạy trên schema chính; người dùng tự chạy khi triển khai.
