# Implementation Plan: Gỡ vai trò Chủ cơ sở

**Branch**: `021-revoke-owner-role` | **Date**: 2026-12-24 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/021-revoke-owner-role/spec.md`

## Summary

Thêm hai API cho Quản trị viên: xem trước việc dở dang và gỡ vai trò. Việc gỡ chạy trong một giao dịch: khóa tài khoản và các địa điểm, đếm lại việc dở dang, rồi đổi vai trò, hồ sơ, địa điểm, yêu cầu mở khóa, phiên và thông báo. Quy tắc "chủ cơ sở không hoạt động" có sẵn được mở rộng để tính cả vai trò. Lý do ở [research.md](research.md).

## Technical Context

**Language/Version**: TypeScript 5.7, Node.js

**Primary Dependencies**: NestJS 11, TypeORM 0.3, `typeorm-transactional`, `class-validator`. Không thêm dependency.

**Storage**: MySQL 8.0 InnoDB. Không thêm bảng, cột hay migration

**Testing**: Jest 30, Supertest; live E2E trên MySQL local với schema tạm

**Target Platform**: Backend một instance, chạy sau ngrok

**Project Type**: web-service

**Performance Goals**: Thao tác quản trị hiếm khi dùng; ngang các API quản trị hiện có

**Constraints**: Contract chỉ thêm; không sửa `package.json`, `.env`; không đụng dữ liệu schema chính

**Scale/Scope**: 3 user story, 14 yêu cầu, chỉ `be-datn`

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Nguyên tắc | Kết quả |
|---|---|
| I. Phân tầng | Đạt. Controller → `OwnerRevocationService`. Service khóa dòng và chuyển trạng thái nên dùng TypeORM manager trực tiếp, cùng loại với `PayoutService` mà hiến pháp cho phép |
| II. Toàn vẹn giao dịch | Đạt. Một giao dịch `READ COMMITTED`, khóa theo thứ tự cố định, không gọi dịch vụ ngoài bên trong |
| III. Bảo mật | Đạt. Role Admin và audience `cms`; tăng `tokenVersion` và phát `session.revoked` như khi khóa tài khoản |
| IV. Schema | Đạt. Vẫn 26 bảng; `REVOKED` vừa cột `varchar(20)` có sẵn; cập nhật Swagger |
| V. Đơn giản, có test | Đạt. Dùng lại quy tắc, thông báo và cột có sẵn |

Kiểm tra lại sau thiết kế: không có vi phạm.

**Phạm vi ảnh hưởng**: chạm vùng phân quyền (`identity`). `isOwnerInactive` và `OWNER_ACTIVE_SQL` được dùng ở `booking.service.ts` (tạo đơn), `booking.repository.ts` (phòng trống), `location.repository.ts` (danh sách, chi tiết, liên quan, đã lưu, hỏi đáp). Sau thay đổi, địa điểm thuộc tài khoản không phải Chủ cơ sở sẽ bị ẩn; live `uc03`, `uc04`, `uc07`, `uc14`, `uc15` là ca hồi quy bắt buộc. `uc14` có một địa điểm mẫu thuộc Khách hàng, phải đổi sang một Chủ cơ sở khác. Dữ liệu MySQL local đã kiểm tra ngày 2026-12-24: cả 46 địa điểm đều thuộc Chủ cơ sở.

## Project Structure

### Documentation (this feature)

```text
specs/021-revoke-owner-role/
├── spec.md, plan.md, research.md, data-model.md, quickstart.md, tasks.md
├── contracts/owner-revocation-api.md
└── checklists/{requirements,revocation}.md
```

### Source Code (repository root)

```text
src/
├── assets/enum/user.enum.ts                      # OwnerApplicationStatus.REVOKED
├── dtos/admin/owner.dto.ts                       # DTO lý do, kiểu xem trước
├── utils/owner.util.ts                           # tính cả vai trò
├── repositories/location.repository.ts           # đọc lại vai trò khi tạo, sửa (R9)
├── dtos/input-rules.dto.spec.ts                  # ca lý do
├── services/admin/owner-revocation.service.ts    # mới
├── controllers/admin/owner.controller.ts         # 2 API
└── modules/admin.module.ts                       # đăng ký service
test/uc21-revoke-owner-live-db.e2e-spec.ts        # mới
test/uc14-ui-gaps-live-db.e2e-spec.ts             # địa điểm mẫu
docs/{task.md,usecase-audit.md}
specs/009-uc09-admin-users-owners/contracts/      # dẫn sang contract mới
```

**Structure Decision**: Service riêng, vì `OwnerService` làm việc qua repository và chỉ lo xét duyệt hồ sơ.

## Complexity Tracking

Không có vi phạm.
