# Tasks: Yêu cầu mở khóa và sửa địa điểm đang bị khóa

**Input**: Design documents from `/specs/018-location-unlock-request/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/location-unlock-api.md](contracts/location-unlock-api.md)

**Tests**: Bắt buộc theo hiến pháp mục V và quy tắc DATN. Viết test trước, thấy thất bại, rồi mới viết code. Giữ và commit test.

## Phase 1: Setup

- [ ] T001 Chạy build, lint, unit, mocked E2E và live `uc03|uc07|uc10|uc13` làm mốc, theo `specs/018-location-unlock-request/quickstart.md`
- [ ] T002 Chạy `/speckit-constitution` để sửa mục IV trong `.specify/memory/constitution.md` từ 25 lên 26 bảng (C-01), sau khi được duyệt

## Phase 2: Foundational

- [ ] T003 Tạo `test/uc17-location-unlock-live-db.e2e-spec.ts` với schema tạm và ca migration xuống, lên, chạy lại khi đứt giữa chừng (kịch bản 11)
- [ ] T004 Tạo `src/assets/enum/location.enum.ts`, `src/entities/location/location_unlock_request.entity.ts`, thêm cột vào `src/entities/location/location.entity.ts`, tạo `src/migrations/1798761600000-location-unlock-request.ts`, đăng ký trong `src/data-source.ts`, theo `data-model.md`: `TBLocation.lockReason`, `TBLocation.lockedAt`, `TBLocationUnlockRequest.message`, `.status`, `.rejectReason`, `.decidedBy`, `.decidedAt`

**Checkpoint**: Migration lên và xuống được trên schema tạm.

## Phase 3: User Story 1 - Sửa địa điểm đang ẩn hoặc bị khóa (P1) 🎯 MVP

**Independent Test**: Kịch bản 1, 1b, 2, 3 trong [quickstart.md](quickstart.md).

- [ ] T005 [US1] Thêm ca live hỏng vào `test/uc17-location-unlock-live-db.e2e-spec.ts`: 7 kịch bản US1, mở rồi lưu lại nguyên trạng (kịch bản 1b), API chi tiết của Quản trị viên, lý do và thời điểm khóa được lưu và xóa, khóa lại giữ lý do đầu, địa điểm khóa từ trước (kịch bản 9), mở khóa hai lần chỉ một thông báo
- [ ] T006 [US1] Ghi `TBLocation.lockReason`, `TBLocation.lockedAt`; chuyển giao dịch sang `READ COMMITTED` và khóa dòng địa điểm ngay ở truy vấn đầu trong `updateLocationStatus` của `src/services/admin/admin-moderation.service.ts`; không gửi thông báo khi trạng thái không đổi; thông báo mở khóa nhắc bật hoạt động lại (FR-005, FR-014, R3, R6)
- [ ] T007 [US1] Tách phần dựng chi tiết và thêm `getManagedLocationDetail` trong `src/repositories/location.repository.ts`, có `serviceId`, dịch vụ đang tắt, đủ địa chỉ, `media[].type` chữ thường, đọc yêu cầu qua `dataSource`; API công khai không đổi; thêm DTO vào `src/dtos/location-unlock.dto.ts`; thêm hàm vào `src/services/owner/location.service.ts`, `src/services/admin/location.service.ts` và `GET :id` vào `src/controllers/owner/location.controller.ts`, `src/controllers/admin/location.controller.ts` (FR-001, FR-002, FR-003, FR-004, FR-010, R1, R5)

**Checkpoint**: US1 dùng được riêng; `unlockRequest` là `null` cho tới US2.

## Phase 4: User Story 2 - Gửi yêu cầu mở khóa (P1)

**Independent Test**: Kịch bản 4 trong [quickstart.md](quickstart.md).

- [ ] T008 [US2] Thêm ca kiểm lời nhắn, lý do từ chối, bộ lọc vào `src/dtos/input-rules.dto.spec.ts`; thêm ca live hỏng vào `test/uc17-location-unlock-live-db.e2e-spec.ts`: 6 kịch bản US2, 10 lượt cùng lúc (SC-002), sai chủ, sai vai trò, sai audience
- [ ] T009 [US2] Thêm loại thông báo vào `src/assets/enum/notification.enum.ts`; tạo `src/repositories/location-unlock.repository.ts` (ghi `TBLocationUnlockRequest.message`, `.status`), `src/services/location-unlock.service.ts`, `src/controllers/owner/owner-unlock.controller.ts`, `src/modules/location-unlock.module.ts`, đăng ký trong `src/app.module.ts`, theo contract và R5, R6, R8 (FR-006, FR-007, FR-008, FR-017)

## Phase 5: User Story 3 - Quản trị viên xử lý yêu cầu (P1)

**Independent Test**: Kịch bản 5, 6, 7, 8 trong [quickstart.md](quickstart.md).

- [ ] T010 [US3] Thêm ca live hỏng vào `test/uc17-location-unlock-live-db.e2e-spec.ts`: 7 kịch bản US3, tìm theo từng trường, phân trang, `pendingCount`, người và thời điểm xử lý (FR-013), từ chối được đưa vào hàng đợi đẩy; thêm loại mới vào `src/services/notification-push.service.spec.ts`; mở khóa cùng lúc với gửi và với từ chối (SC-003, SC-004)
- [ ] T011 [US3] Thêm danh sách và từ chối vào `src/repositories/location-unlock.repository.ts`, `src/services/location-unlock.service.ts`; ghi `TBLocationUnlockRequest.rejectReason`, `.decidedBy`, `.decidedAt`, khóa địa điểm trước (R6); tạo `src/controllers/admin/admin-unlock.controller.ts`; thêm `LOCATION_UNLOCK_REJECTED` vào `pushTypes` của `src/services/notification-push.service.ts` (FR-009, FR-012, FR-013)
- [ ] T012 [US3] Chuyển yêu cầu đang chờ thành `APPROVED` khi mở khóa trong `src/services/admin/admin-moderation.service.ts`, nhận `adminId` từ `src/services/admin/admin-booking.service.ts`; import module mới trong `src/modules/admin.module.ts` (FR-011, FR-013, R7)

**Checkpoint**: Live `uc10`, `uc13` vẫn đạt.

## Phase 6: User Story 4 - Video đi cùng ảnh (P2)

**Independent Test**: Kịch bản 10, 10b trong [quickstart.md](quickstart.md).

- [ ] T013 [US4] Thêm ca quy tắc bộ tệp vào `src/dtos/input-rules.dto.spec.ts` và ca live ảnh bìa hỏng vào `test/uc17-location-unlock-live-db.e2e-spec.ts` cho danh sách công khai, chủ cơ sở, Quản trị viên, liên quan, đơn của khách, với `type` là `VIDEO` và `video`; địa điểm cũ chỉ có video, địa điểm cũ có 2 video (kịch bản 10b)
- [ ] T014 [US4] Thêm quy tắc vào `src/common/validators/validators.ts`, dùng ở `src/dtos/location/createLocation.dto.ts`, `src/dtos/location/updateLocation.dto.ts`; bỏ video khỏi ảnh bìa ở `src/repositories/location.repository.ts`, `src/repositories/booking.repository.ts`; bỏ phép nối ảnh thừa ở truy vấn địa điểm liên quan (FR-015, FR-016, R9)

## Phase 7: Polish & Cross-Cutting

- [ ] T015 [P] Dẫn `specs/007-uc07-owner-management/contracts/uc07-owner-management.md` và `specs/010-uc10-admin-moderation-refunds/contracts/uc10-admin-moderation-refunds.md` sang contract mới
- [ ] T016 Chạy đủ lệnh trong `specs/018-location-unlock-request/quickstart.md`, gồm toàn bộ live; cập nhật `docs/task.md` (bỏ dòng `NEXT` cũ của UC-08.2, thêm `NEXT -> cms-datn`), `docs/usecase-audit.md`

## Dependencies

T001 → T002 → T003 → T004 → T005 → T006 → T007 → T008 → T009 → T010 → T011 → T012 → T013 → T014 → T016. T015 làm lúc nào cũng được. US4 độc lập với US2, US3 nhưng cùng sửa một tệp test nên làm lần lượt.

## Implementation Strategy

MVP là US1: chủ cơ sở sửa được địa điểm bị khóa. US2 và US3 phải ra cùng nhau vì gửi mà không ai xử lý thì vô ích.
