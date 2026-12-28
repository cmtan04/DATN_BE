# Implementation Plan: Yêu cầu mở khóa tài khoản

**Branch**: `023-account-unlock-request` | **Date**: 2026-12-24 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/023-account-unlock-request/spec.md`

## Summary

Lưu lý do và thời điểm khóa trên tài khoản, trả chúng khi đăng nhập đúng mật khẩu. Thêm bảng yêu cầu mở khóa tài khoản, API công khai để gửi bằng email và mật khẩu, API cho Quản trị viên xem và từ chối. Mở khóa vẫn qua API đang có và tự chấp nhận yêu cầu đang chờ. Kết quả gửi thêm qua email. Lý do ở [research.md](research.md).

## Technical Context

**Language/Version**: TypeScript 5.7, Node.js

**Primary Dependencies**: NestJS 11, TypeORM 0.3, `typeorm-transactional`, `class-validator`, `bcrypt`. Không thêm dependency.

**Storage**: MySQL 8.0 InnoDB; thêm 1 bảng, 2 cột, 1 migration

**Testing**: Jest 30, Supertest; live E2E trên MySQL local với schema tạm

**Target Platform**: Backend một instance, chạy sau ngrok

**Project Type**: web-service

**Performance Goals**: Như các API danh sách quản lý hiện có. Đăng nhập bình thường không thêm truy vấn; chỉ tài khoản bị khóa mới thêm một

**Constraints**: Contract chỉ thêm, trừ lý do khóa thành bắt buộc (C-01); không sửa `package.json`, `.env`; không chạy migration trên schema chính

**Scale/Scope**: 3 user story, 16 yêu cầu, chỉ `be-datn`

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Nguyên tắc | Kết quả |
|---|---|
| I. Phân tầng | Đạt. Controller → `AuthService` / `AccountUnlockService` → `AccountUnlockRepository`; thông báo và email qua sự kiện |
| II. Toàn vẹn giao dịch | Đạt. Khóa dòng tài khoản trước mọi lần ghi; bcrypt và SMTP nằm ngoài giao dịch |
| III. Bảo mật | Đạt. API gửi công khai nhưng kiểm mật khẩu và giới hạn 10 lần/phút; lý do khóa chỉ trả sau khi đúng mật khẩu; API quản lý có role và audience |
| IV. Schema | **Cần sửa hiến pháp**: 26 → 27 bảng (C-02). Bảng mới có cột audit và xóa mềm, migration có `up`, `down`; cập nhật Swagger |
| V. Đơn giản, có test | Đạt. Theo khuôn của `location-unlock`; không thêm API chấp nhận riêng, không gộp hai bảng |

Kiểm tra lại sau thiết kế: chỉ còn C-02, chờ duyệt ở GATE 2.

**Phạm vi ảnh hưởng (chạm `auth`)**: `AuthService.signIn` chỉ được `AuthController` gọi; chỉ nhánh tài khoản bị khóa đổi, mã lỗi và HTTP giữ nguyên. `AdminUserService.updateUserStatus` chỉ được `AdminUserController` gọi. Không đổi JWT, guard, làm mới phiên hay đặt lại mật khẩu.

**Test cũ phải sửa**: `test/backend-review-live-db.e2e-spec.ts` khóa chủ cơ sở không có lý do. `test/uc19-notification-audience-live-db.e2e-spec.ts` có 2 chỗ mở tài khoản đang hoạt động để lấy thông báo. `test/uc09-live-db.e2e-spec.ts` tự khóa mình không có lý do nên sẽ báo lỗi vì lý do khác. `test/uc01-account.e2e-spec.ts` khai báo provider bằng tay nên cần thêm phụ thuộc mới. Các ca dựng `AuthService`, `AdminUserService` bằng tay cần thêm phụ thuộc mới.

## Project Structure

### Documentation (this feature)

```text
specs/023-account-unlock-request/
├── spec.md, plan.md, research.md, data-model.md, quickstart.md, tasks.md
├── contracts/account-unlock-api.md
└── checklists/{requirements,security}.md
```

### Source Code (repository root)

```text
.specify/memory/constitution.md                          # 27 bảng (C-02)
src/
├── assets/enum/notification.enum.ts                     # ACCOUNT_UNLOCK_REQUESTED
├── common/errors/error-catalog.ts                       # UNLOCK_ACCOUNT_NOT_LOCKED
├── entities/user/user_default.entity.ts                 # lockReason, lockedAt
├── entities/user/account_unlock_request.entity.ts       # mới
├── migrations/1798934400000-account-unlock-request.ts   # mới
├── data-source.ts                                       # đăng ký
├── dtos/account-unlock.dto.ts                           # mới
├── dtos/admin/user.dto.ts                               # lý do bắt buộc khi khóa
├── dtos/input-rules.dto.spec.ts
├── repositories/account-unlock.repository.ts            # mới
├── services/account-unlock.service.ts                   # mới
├── services/auth.service.ts (+ .spec.ts)                # chi tiết khóa, gửi yêu cầu
├── services/admin/admin-user.service.ts (+ .spec.ts)    # lưu lý do, chấp nhận yêu cầu
├── controllers/auth.controller.ts                       # POST /auth/unlock-requests
├── controllers/admin/admin-account-unlock.controller.ts # mới
├── modules/account-unlock.module.ts                     # mới
└── modules/{auth,admin}.module.ts                       # import module mới
test/uc23-account-unlock-live-db.e2e-spec.ts             # mới
test/{backend-review-live-db,uc09-live-db,uc19-notification-audience-live-db,uc01-account,throttle}.e2e-spec.ts
docs/{task.md,usecase-audit.md}
specs/{001-uc01-account-management,009-uc09-admin-users-owners}/contracts/  # dẫn sang contract mới
```

**Structure Decision**: Module riêng, không phụ thuộc `AuthModule` nên `AuthModule` và `AdminModule` cùng import được mà không vòng lặp.

## Complexity Tracking

Không có vi phạm cần giải trình ngoài C-02.
