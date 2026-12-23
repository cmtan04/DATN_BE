# Tasks: Gỡ vai trò Chủ cơ sở

**Input**: Design documents from `/specs/021-revoke-owner-role/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/owner-revocation-api.md](contracts/owner-revocation-api.md)

**Tests**: Bắt buộc theo hiến pháp mục V và quy tắc DATN. Viết test trước, thấy thất bại, rồi mới viết code. Giữ và commit test.

## Phase 1: Setup

- [X] T001 Cài dependency từ lockfile trong worktree (`npm ci`), chạy build, lint, unit, mocked E2E và live `uc03|uc04|uc07|uc09|uc14|uc15` làm mốc, theo `specs/021-revoke-owner-role/quickstart.md`

## Phase 2: Foundational

- [X] T002 Tạo `test/uc21-revoke-owner-live-db.e2e-spec.ts` với schema tạm và hàm tạo tài khoản, địa điểm, đơn, khoản chi trả
- [X] T003 Thêm `REVOKED` vào `OwnerApplicationStatus` trong `src/assets/enum/user.enum.ts` (data-model.md `TBOwnerApplication.status`); thêm `RevokeOwnerRequestDto` và kiểu bản xem trước vào `src/dtos/admin/owner.dto.ts` (data-model.md `RevokeOwnerRequestDto.reason`)

**Checkpoint**: Schema tạm dựng được, build đạt.

## Phase 3: User Story 1 - Quản trị viên gỡ vai trò (P1) 🎯 MVP

**Independent Test**: Kịch bản 1 đến 6, 11, 12, 13, 15 trong [quickstart.md](quickstart.md).

- [X] T004 [US1] Thêm ca live hỏng cho kịch bản 1 đến 6, 11, 12, 13, 15 vào `test/uc21-revoke-owner-live-db.e2e-spec.ts`, gồm ca địa điểm còn bật nhưng chủ không còn là Chủ cơ sở (R1); thêm ca lý do vào `src/dtos/input-rules.dto.spec.ts`
- [X] T005 [US1] Mở rộng `isOwnerInactive` và `OWNER_ACTIVE_SQL` trong `src/utils/owner.util.ts` để tính cả vai trò (FR-009, R1); đổi địa điểm mẫu `places.foreign` trong `test/uc14-ui-gaps-live-db.e2e-spec.ts` sang một Chủ cơ sở khác
- [X] T006 [US1] Tạo `src/services/admin/owner-revocation.service.ts` với `revoke`: khóa theo R2, ghi data-model.md `TBUserDefault.userRole`, `TBUserDefault.ownerRequestStatus`, `TBUserDefault.isApplyingForOwner`, `TBUserDefault.tokenVersion`, `TBOwnerApplication.status`, `TBOwnerApplication.rejectReason`, `TBOwnerApplication.reviewedBy`, `TBOwnerApplication.reviewedAt`, `TBLocation.isActive` (theo id đã khóa); đóng yêu cầu mở khóa, ghi data-model.md `TBLocationUnlockRequest.status`, `TBLocationUnlockRequest.rejectReason`, `TBLocationUnlockRequest.decidedBy`, `TBLocationUnlockRequest.decidedAt` (R7); thông báo có id người dùng ở tham số thứ hai của `stage()` (R6); phát `session.revoked` sau commit (FR-001, FR-002, FR-008, FR-010, FR-011, FR-014)
- [X] T007 [US1] Thêm `POST /admin/owners/:userId/revoke` kèm `@HttpCode(200)` và Swagger vào `src/controllers/admin/owner.controller.ts`, đăng ký service trong `src/modules/admin.module.ts`

**Checkpoint**: Gỡ được Chủ cơ sở không còn việc dở dang. Chưa phát hành riêng khi thiếu US2.

## Phase 4: User Story 2 - Chặn khi còn việc dở dang (P1)

**Independent Test**: Kịch bản 7 đến 10 và 16 trong [quickstart.md](quickstart.md).

- [X] T008 [US2] Thêm ca live hỏng cho kịch bản 7 đến 10 vào `test/uc21-revoke-owner-live-db.e2e-spec.ts`, gồm đơn thuộc địa điểm đã xóa và bản xem trước khớp với `blockers`, hủy đơn cùng lúc với gỡ, thông báo nêu số tiền còn nợ
- [X] T009 [US2] Thêm hàm đếm việc dở dang dùng chung (R3, R4) và `preview` vào `src/services/admin/owner-revocation.service.ts`; gọi lại sau khi khóa trong `revoke`, đếm đơn trước rồi mới đếm khoản chi trả (R2), trả 409 theo R8; thêm số tiền còn nợ vào thông báo (R6) (FR-003, FR-004, FR-005, FR-006, FR-007)
- [X] T010 [US2] Thêm `GET /admin/owners/:userId/revocation` kèm Swagger vào `src/controllers/admin/owner.controller.ts`
- [X] T011 [US2] Thêm ca live hỏng cho kịch bản 16 vào `test/uc21-revoke-owner-live-db.e2e-spec.ts`; đọc lại vai trò trong `createLocation`, `updateOwnerLocation` của `src/repositories/location.repository.ts` theo R9 (FR-009, FR-013, SC-003)

**Checkpoint**: Luồng gỡ an toàn để dùng.

## Phase 5: User Story 3 - Đăng ký lại (P2)

**Independent Test**: Kịch bản 14 trong [quickstart.md](quickstart.md).

- [X] T012 [US3] Thêm ca live cho kịch bản 14 vào `test/uc21-revoke-owner-live-db.e2e-spec.ts` (FR-012, FR-013); dự kiến đạt nhờ T006, nếu hỏng thì sửa ở `src/services/user.service.ts` hoặc `src/repositories/owner-application.repository.ts`

## Phase 6: Polish & Cross-Cutting

- [X] T013 [P] Dẫn contract trong `specs/009-uc09-admin-users-owners/contracts/` sang contract mới
- [X] T014 Chạy đủ lệnh trong `specs/021-revoke-owner-role/quickstart.md`, gồm toàn bộ live; cập nhật `docs/usecase-audit.md` (UC-09.5) và `docs/task.md` (`NEXT -> cms-datn`)

## Dependencies

- T001 → T002, T003 → US1 → US2 → US3 → Polish. US2 và US3 dùng service của US1.
- Trong mỗi story: test hỏng trước, code sau.

## Parallel Opportunities

- T013 độc lập với mọi task code. Các task còn lại chạm chung tệp test hoặc service nên chạy tuần tự.

## Implementation Strategy

US1 rồi US2 mới đủ để phát hành: US1 một mình cho phép gỡ khi còn đơn. US3 chủ yếu là kiểm chứng.
