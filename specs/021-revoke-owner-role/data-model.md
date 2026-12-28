# Data Model: Gỡ vai trò Chủ cơ sở

Không thêm bảng, cột hay migration.

## TBUserDefault

| Trường | Khi gỡ |
|---|---|
| `TBUserDefault.userRole` | `OWNER` → `USER` |
| `TBUserDefault.ownerRequestStatus` | → `NONE` |
| `TBUserDefault.isApplyingForOwner` | → `false` |
| `TBUserDefault.tokenVersion` | +1 |
| `TBUserDefault.status` | không đổi |

## TBOwnerApplication

| Trường | Quy tắc |
|---|---|
| `TBOwnerApplication.status` | thêm giá trị `REVOKED` (`varchar(20)`) |
| `TBOwnerApplication.rejectReason` | lý do gỡ |
| `TBOwnerApplication.reviewedBy` | Quản trị viên gỡ |
| `TBOwnerApplication.reviewedAt` | thời điểm gỡ |

Chuyển trạng thái: `PENDING → APPROVED | REJECTED`, `APPROVED → REVOKED`. `REJECTED`, `REVOKED` là trạng thái cuối; đăng ký lại tạo dòng mới.

## TBLocation

`TBLocation.isActive` → `false` với mọi địa điểm của người đó. `isLocked`, `ownerId` không đổi.

## TBLocationUnlockRequest

Yêu cầu `PENDING` của các địa điểm đó → `REJECTED`, ghi `TBLocationUnlockRequest.status`, `TBLocationUnlockRequest.rejectReason` (`varchar(500)`), `TBLocationUnlockRequest.decidedBy`, `TBLocationUnlockRequest.decidedAt`.

## RevokeOwnerRequestDto

`RevokeOwnerRequestDto.reason`: chuỗi, bắt buộc, cắt khoảng trắng hai đầu, 1 đến 500 ký tự.

## Điều kiện chặn

| Dữ liệu | Chặn khi |
|---|---|
| `TBBooking` | trạng thái chưa kết thúc theo R3 trong [research.md](research.md) |
| `TBOwnerPayout` | `PROCESSING`; hoặc `PENDING`, `FAILED` khi có `TBOwnerBankAccount` |
