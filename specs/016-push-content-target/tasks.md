# Tasks: Thông báo đẩy có nội dung thật và mở đúng màn

**Input**: Design documents from `/specs/016-push-content-target/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/notification-target.md](contracts/notification-target.md)

**Tests**: Bắt buộc theo hiến pháp mục V và quy tắc DATN. Viết test trước, thấy thất bại, rồi mới viết code. Giữ và commit test.

## Phase 1: Setup

- [X] T001 Chạy build, lint, unit, mocked E2E trên nhánh `016-push-content-target` làm mốc, theo `specs/016-push-content-target/quickstart.md`

## Phase 2: Foundational

- [X] T002 Tạo `test/uc16-push-target-live-db.e2e-spec.ts` với schema tạm và tài khoản `e2e-*`; ca migration `up`, `up`, `down`, `up` giữ nguyên dòng cũ (FR-005, FR-012)
- [X] T003 Thêm `tb_notification.bookingCode` và `tb_notification.locationId` theo `data-model.md` vào `src/entities/notifications.entity.ts`; tạo `src/migrations/1798675200000-notification-target.ts` theo `data-model.md` mục Migration; chạy thêm migration này trong `test/uc02-notifications-live.e2e-spec.ts`
- [X] T004 Sửa ca trong `src/repositories/notification.repository.spec.ts`, rồi thêm hai trường tùy chọn vào `CreateNotificationData` và `mapResponse` trong `src/repositories/notification.repository.ts`, vào `NotificationResponseDto` trong `src/dtos/notification.dto.ts` kèm Swagger (FR-009)

**Checkpoint**: Migration chạy hai chiều trên schema tạm; danh sách trả hai mã trống.

## Phase 3: User Story 1 - Nội dung thật (P1) 🎯 MVP

**Independent Test**: Kịch bản 2, 3 trong [quickstart.md](quickstart.md).

- [X] T005 [US1] Sửa `src/services/notification-push.service.spec.ts`: thay ca câu chung bằng nội dung thật; thêm ca hai loại ở FR-002, cắt 500 ký tự có emoji, ưu tiên và kênh, chạy qua đủ 13 loại được đẩy, dữ liệu có và không có mã, loại không được đẩy, log lỗi không có nội dung (FR-001–FR-004, FR-009–FR-011)
- [X] T006 [US1] Sửa `src/services/notification-push.service.ts` theo R3, R4, R5 và contract

**Checkpoint**: Thông báo đẩy đọc được mà không cần mở ứng dụng.

## Phase 4: User Story 2 - Mã để mở đúng màn (P1)

**Independent Test**: Kịch bản 4, 5 trong [quickstart.md](quickstart.md).

- [X] T007 [US2] Thêm ca unit vào `src/services/notification-lifecycle.spec.ts`, `src/services/bookingProcess.service.spec.ts`, `src/services/admin/admin-moderation.service.spec.ts`: dòng của khách có mã, dòng của Chủ cơ sở và Quản trị viên không có, đơn hoàn tiền không đọc được thì mã trống; thêm `manager.findOne` và `bookingId` vào dữ liệu giả của spec cuối
- [X] T008 [US2] Viết ca live trong `test/uc16-push-target-live-db.e2e-spec.ts` cho mọi dòng của bảng "Nơi ghi" trong `data-model.md`, đọc lại qua API danh sách; mỗi nơi một ca cho SSE và phản hồi đánh dấu đã đọc (FR-009)
- [X] T009 [US2] Ghi `bookingCode` cho khách trong `src/services/notification-writer.service.ts`, `src/services/bookingProcess.service.ts` (thanh toán, hoàn cọc đến muộn, quản trị viên hủy), `src/services/booking.service.ts` (nhận phòng), `src/utils/booking-closure.util.ts` (hoàn tất), `src/services/booking-closure.service.ts` (báo và kết luận không đến; vòng lặp kết luận chỉ ghi mã cho khách)
- [X] T010 [US2] Ghi `bookingCode` trong `tellGuest` của `src/services/admin/admin-moderation.service.ts` theo R6
- [X] T011 [US2] Ghi `locationId` cho `QUESTION_ANSWERED` trong `src/services/location-question.service.ts` (FR-008)

**Checkpoint**: Mọi dòng của bảng "Nơi ghi" đạt.

## Phase 5: Polish

- [X] T012 Chạy toàn bộ [quickstart.md](quickstart.md) và mọi bộ live có từ trước (SC-003); `uc01-live-db` trỏ tới server và schema tạm đã chạy migration, không dùng schema chính
- [X] T013 Cập nhật `docs/task.md`, `docs/usecase-audit.md`: trường mới, migration cần chạy trước khi phát hành, việc cho `mobile-app`; ghi chú trong `specs/002-uc02-notification-management/contracts/notifications-api.md` rằng quy định câu chung được 016 thay

## Dependencies

- Phase 1 → 2 → US1, US2 → 5. US1 và US2 độc lập sau Phase 2.
- T002 trước T003. T007, T008 trước T009–T011.

## Implementation Strategy

MVP là US1. Mỗi user story một commit, chạy unit và ca live của story đó trước khi sang story sau.
