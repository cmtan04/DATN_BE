# Tasks: Đánh dấu tất cả thông báo là đã đọc

**Input**: Design documents from `/specs/020-mark-all-read/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/mark-all-read.md](contracts/mark-all-read.md)

**Tests**: Bắt buộc theo hiến pháp mục V và quy tắc DATN. Viết test trước, thấy thất bại, rồi mới viết code. Giữ và commit test.

## Phase 1: Setup

- [ ] T001 Chạy build, lint, unit, mocked E2E trên nhánh `020-mark-all-read` làm mốc, theo `specs/020-mark-all-read/quickstart.md`

## Phase 2: Foundational

Không có: không migration, không hạ tầng mới.

## Phase 3: User Story 1 và 2 - Đọc hết, đúng người và đúng phía (P1) 🎯 MVP

Hai story là một câu lệnh cập nhật nên làm cùng nhau; kiểm thử tách riêng.

**Independent Test**: Kịch bản 1–7 trong [quickstart.md](quickstart.md).

### Tests

- [ ] T002 [P] [US1] Thêm ca thất bại vào `src/repositories/notification.repository.spec.ts` và `src/services/notification.service.spec.ts`: một lần `update` với điều kiện ở `data-model.md`, trả số dòng, trả 0 khi không còn gì (FR-001, FR-004, FR-005)
- [ ] T003 [P] [US2] Thêm ca thất bại vào `test/uc02-notifications.e2e-spec.ts`: `PATCH /notifications/read-all` lấy người dùng và phía từ token, bỏ qua `userId`, `audience` client gửi lên, token không có `aud` được coi là `client`, không token trả 401 (FR-002, FR-003)
- [ ] T004 [US1] Tạo `test/uc20-mark-all-read-live-db.e2e-spec.ts` với schema tạm và tài khoản `e2e-*`: kịch bản 1, 5, 6 của `quickstart.md` (FR-001, FR-004, FR-005, SC-001, SC-003)
- [ ] T005 [US2] Thêm kịch bản 2, 3, 4, 7 vào `test/uc20-mark-all-read-live-db.e2e-spec.ts`; so mọi cột của các dòng không được đổi, và nội dung, `createdAt` của các dòng được đổi (FR-002, FR-006, SC-002)

### Implementation

- [ ] T006 [US1] Thêm `markAllRead(userId, audience)` vào `src/repositories/notification.repository.ts` theo R1, R2 và `data-model.md`
- [ ] T007 [US1] Thêm `MarkAllReadResponseDto` vào `src/dtos/notification.dto.ts`, `markAllCurrentUserNotificationsRead` vào `src/services/notification.service.ts`, và route kèm Swagger vào `src/controllers/notification.controller.ts` theo `contracts/mark-all-read.md`

**Checkpoint**: API dùng được cho cả ba client.

## Phase 4: Polish

- [ ] T008 Chạy toàn bộ [quickstart.md](quickstart.md), cùng bộ live `uc19` và `uc02-notifications-live` (FR-007, SC-004)
- [ ] T009 Cập nhật `docs/task.md` (mốc `NEXT -> cms-datn`, rồi `fe-datn`, `mobile-app`), `docs/usecase-audit.md`, `specs/002-uc02-notification-management/contracts/notifications-api.md`

## Dependencies

- T001 → T002–T005 → T006 → T007 → T008 → T009.
- T005 sửa cùng file với T004 nên làm sau.

## Parallel Opportunities

T002 và T003 sửa file khác nhau, làm song song được.

## Implementation Strategy

Cả tính năng là MVP. Một commit code kèm test, một commit tài liệu.
