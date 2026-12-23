# Tasks: Tách thông báo quản lý khỏi app và web

**Input**: Design documents from `/specs/019-notification-audience/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/notification-audience.md](contracts/notification-audience.md)

**Tests**: Bắt buộc theo hiến pháp mục V và quy tắc DATN. Viết test trước, thấy thất bại, rồi mới viết code. Giữ và commit test.

## Phase 1: Setup

- [X] T001 Chạy build, lint, unit, mocked E2E trên nhánh `019-notification-audience` làm mốc, theo `specs/019-notification-audience/quickstart.md`

## Phase 2: Foundational

- [X] T002 Tạo `test/uc19-notification-audience-live-db.e2e-spec.ts` với schema tạm và tài khoản `e2e-*`; ca migration `up`, `up`, `down`, `up` giữ nguyên số dòng, nội dung, `isRead`, `updatedAt` (FR-009)
- [X] T003 Thêm `tb_notification.audience` theo `data-model.md` vào `src/entities/notifications.entity.ts`; tạo `src/migrations/1798848000000-notification-audience.ts` với phần thêm và bỏ cột theo `data-model.md` mục Migration; chạy thêm migration này trong `test/uc02-notifications-live.e2e-spec.ts`, ngay sau `migration.up(runner)` trong ca "rolls back history with the transaction…" (lúc đó `tb_booking`, `type`, `eventKey`, `bookingCode` đều đã có, và không ca nào sau đó gỡ migration UC-02)
- [X] T004 Sửa `src/repositories/notification.repository.spec.ts`, rồi thêm `audience` bắt buộc vào `CreateNotificationData` và `mapResponse` trong `src/repositories/notification.repository.ts`, thêm `audience` vào `NotificationResponseDto` trong `src/dtos/notification.dto.ts` kèm Swagger (FR-001, R3)
- [X] T005 Viết ca live trong `test/uc19-notification-audience-live-db.e2e-spec.ts` cho mọi dòng của bảng "Nơi ghi" trong `data-model.md`; thêm khẳng định `audience` vào các spec unit đang kiểm tra thông báo (FR-002)
- [X] T006 Ghi `audience` theo bảng "Nơi ghi" trong `src/services/notification-writer.service.ts`, `src/services/booking.service.ts`, `src/services/bookingProcess.service.ts`, `src/services/booking-closure.service.ts`, `src/utils/booking-closure.util.ts`, `src/services/bank-transfer.service.ts`, `src/services/payout.service.ts`; vòng lặp kết luận không đến ghi `client` cho người đặt và `cms` cho Chủ cơ sở
- [X] T007 Ghi `audience` theo bảng "Nơi ghi" trong `src/services/location-question.service.ts`, `src/services/location-review.service.ts`, `src/services/location-unlock.service.ts`, `src/services/admin/admin-moderation.service.ts`, `src/services/admin/admin-user.service.ts`, `src/services/admin/owner.service.ts`

**Checkpoint**: Build đạt, nghĩa là không nơi nào quên ghi phía. Chưa đổi gì người dùng thấy.

## Phase 3: User Story 1 và 2 - Mỗi phía chỉ thấy thông báo của mình (P1) 🎯 MVP

Hai story dùng chung một bộ lọc nên làm cùng nhau; kiểm thử tách theo phía.

**Independent Test**: Kịch bản 2, 3, 4, 5 trong [quickstart.md](quickstart.md).

- [X] T008 [US1] Viết ca thất bại trước ở `src/services/notification.service.spec.ts`, `src/repositories/notification.repository.spec.ts`, `test/uc02-notifications.e2e-spec.ts` cho token `client`: danh sách, trang, bộ đếm, SSE, đánh dấu đã đọc của phía kia trả 404, token không có `aud` được coi là `client` (FR-003–FR-006)
- [X] T009 [US2] Viết ca tương tự cho token `cms`, thêm thông báo chung thấy ở cả hai phía và dùng chung trạng thái đã đọc, cùng các file ở T008
- [X] T010 [US1] Lọc theo `audience` trong `findByUserId`, `countUnread` của `src/repositories/notification.repository.ts` và truyền phía qua `src/services/notification.service.ts`, gồm 404 theo R7
- [X] T011 [US2] Truyền `aud` của token vào hai API và lọc SSE theo `aud` của phiên trong `src/controllers/notification.controller.ts` (FR-004, FR-005)
- [X] T012 [US1] Viết ca live kịch bản 2, 3, 4, 5 trong `test/uc19-notification-audience-live-db.e2e-spec.ts` cho cả hai phía; thêm ca Chủ cơ sở bị chuyển về khách thường không thấy thông báo quản lý

**Checkpoint**: App, web và CMS tách hẳn với thông báo mới.

## Phase 4: User Story 3 - Không đẩy thông báo quản lý (P2)

**Independent Test**: Kịch bản 6 trong [quickstart.md](quickstart.md).

- [X] T013 [US3] Sửa `src/services/notification-push.service.spec.ts`: loại dùng chung chỉ đẩy khi không phải `cms`, ba loại ở R5 không đẩy; thêm ca live kịch bản 6; sửa ca "leads the owner nowhere special about the same payment" trong `test/uc16-push-target-live-db.e2e-spec.ts` thành: Chủ cơ sở có dòng thông báo nhưng không có gì được đẩy (FR-007)
- [X] T014 [US3] Sửa `src/services/notification-push.service.ts` theo R5

**Checkpoint**: Điện thoại chỉ nhận thông báo phía đặt phòng.

## Phase 5: User Story 4 - Xếp phía cho thông báo cũ (P2)

**Independent Test**: Kịch bản 1 trong [quickstart.md](quickstart.md).

- [X] T015 [US4] Thêm vào `test/uc19-notification-audience-live-db.e2e-spec.ts` dòng cũ cho từng luật 1a–7 (gồm `GENERAL` với `refund:%`), dòng không có `eventKey`, đơn đã xóa mềm, đơn không còn, thông báo trạng thái tài khoản; khẳng định lại số dòng, nội dung, `isRead`, `updatedAt` trên các dòng đã đổi phía (FR-008, FR-009)
- [X] T016 [US4] Thêm phần cập nhật dữ liệu bằng SQL trực tiếp theo `data-model.md` mục Migration vào `src/migrations/1798848000000-notification-audience.ts`

**Checkpoint**: Thông báo cũ hiện đúng phía, không mất dòng nào.

## Phase 6: Polish

- [X] T017 Chạy toàn bộ [quickstart.md](quickstart.md) và mọi bộ live có từ trước (FR-010, SC-004); `uc01-live-db` trỏ tới server và schema tạm, không dùng schema chính
- [X] T018 Cập nhật `docs/task.md`, `docs/usecase-audit.md`: trường mới, migration cần chạy trước khi phát hành; ghi chú trong `specs/002-uc02-notification-management/contracts/notifications-api.md` và `specs/016-push-content-target/contracts/notification-target.md`, `specs/018-location-unlock-request/contracts/location-unlock-api.md`, `specs/012-auto-refund-payout/contracts/auto-transfer-api.md`, `specs/011-srs-alignment/data-model.md` phần được 019 thay, gồm đoạn che nội dung đẩy trong `docs/task.md`

## Dependencies

- Phase 1 → 2 → 3 → 6. US3 và US4 độc lập với nhau, chỉ cần Phase 2.
- T002 trước T003; T005 trước T006, T007; T008, T009 trước T010, T011; T013 trước T014; T015 trước T016.
- T016 phải xong trước khi phát hành, vì migration ở T003 chỉ chạy một lần trên mỗi schema.

## Parallel Opportunities

Sau Phase 2, US3 (T013, T014) và US4 (T015, T016) sửa file nguồn khác nhau, nhưng cùng thêm ca vào `test/uc19-notification-audience-live-db.e2e-spec.ts`, nên làm lần lượt.

## Implementation Strategy

MVP là Phase 3. Mỗi phase một commit, chạy unit và ca live của phase đó trước khi sang phase sau.

## Phase 7: Convergence

- [X] T019 Thêm ca live trong `test/uc19-notification-audience-live-db.e2e-spec.ts` cho nhận phòng, hoàn thành, không đến, hủy và hoàn tiền: mỗi dòng của bảng "Nơi ghi" có khẳng định phía per SC-002 (partial)
