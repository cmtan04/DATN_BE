# Tasks: Hỏi đáp công khai với chủ phòng và mở số điện thoại sát ngày nhận phòng

**Input**: Design documents from `/specs/015-host-qa/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/host-qa-api.md](contracts/host-qa-api.md); spec `014-cms-ui-gaps` đã vào `develop`

**Tests**: Bắt buộc theo hiến pháp mục V và quy tắc DATN. Viết test trước, thấy thất bại, rồi mới viết code. Giữ và commit test.

## Phase 1: Setup

- [X] T001 Rebase nhánh `015-host-qa` lên `origin/develop` đã có 014; chạy build, lint, unit, mocked E2E làm mốc, theo `specs/015-host-qa/quickstart.md`
- [X] T002 Chạy `/speckit-constitution` để sửa mục IV trong `.specify/memory/constitution.md` từ 24 lên 25 bảng (C-01), sau khi được duyệt

## Phase 2: Foundational

- [X] T003 Tạo `src/entities/location/location_question.entity.ts` theo `data-model.md`: `tb_location_question.locationId`, `tb_location_question.userId`, `tb_location_question.content`, `tb_location_question.answer`, `tb_location_question.answeredAt`, `tb_location_question.isHidden` và hai chỉ mục; đăng ký trong danh sách `entities` của `src/data-source.ts`
- [X] T004 Tạo `src/migrations/1798588800000-location-question.ts` theo `data-model.md` mục Migration
- [X] T005 Tạo `test/uc15-host-qa-live-db.e2e-spec.ts` với schema tạm, tài khoản `e2e-*`, hàm tạo đơn ở từng trạng thái và khoảng cách giờ; ca migration `up`, `down`, `up`

**Checkpoint**: Migration chạy hai chiều trên schema tạm, build đạt.

## Phase 3: User Story 1 - Hỏi đáp công khai (P1) 🎯 MVP

**Independent Test**: Kịch bản 1–4 trong [quickstart.md](quickstart.md).

- [X] T006 [P] [US1] Viết `src/utils/contact-filter.util.spec.ts` với bộ mẫu của SC-003, rồi tạo `src/utils/contact-filter.util.ts` theo R6
- [X] T007 [US1] Viết ca live trong `test/uc15-host-qa-live-db.e2e-spec.ts`: 8 kịch bản của US1, gửi đồng thời, hai lần trả lời đầu cùng lúc, độ dài biên, địa điểm bị khóa, tạm ngưng, đã xóa, người hỏi bị xóa, phản hồi không có email và số, lọc và `unansweredCount` của Chủ cơ sở, thông báo đẩy được yêu cầu đúng một lần, địa điểm tạm ngưng vẫn trả lời được
- [X] T008 [US1] Thêm `QUESTION_CREATED`, `QUESTION_ANSWERED` vào `src/assets/enum/notification.enum.ts` và loại sau vào `src/services/notification-push.service.ts`
- [X] T009 [US1] Tạo `src/dtos/location-question.dto.ts` (ràng buộc `tb_location_question.content`, `tb_location_question.answer` theo `data-model.md`), `src/repositories/location-question.repository.ts`, `src/services/location-question.service.ts` theo R7, R8, R9
- [X] T010 [US1] Tạo `src/controllers/location-question.controller.ts`, `src/controllers/owner/owner-question.controller.ts`, `src/modules/location-question.module.ts` theo contract, kèm mô tả Swagger; đăng ký trong `src/app.module.ts`

**Checkpoint**: Khách hỏi được trước khi số điện thoại bị ẩn.

## Phase 4: User Story 2 - Mở số sát ngày nhận phòng (P1)

**Independent Test**: Kịch bản 5–7 trong [quickstart.md](quickstart.md).

- [X] T011 [P] [US2] Viết `src/utils/contact-visibility.util.spec.ts` (mọi trạng thái đơn; trên, đúng và dưới 72 giờ; qua giờ trả phòng; theo giờ và theo đêm), rồi tạo `src/utils/contact-visibility.util.ts` theo R2
- [X] T012 [US2] Viết ca live trong `test/uc15-host-qa-live-db.e2e-spec.ts`: 8 kịch bản của US2 cho mọi dòng của bảng R3, gồm CSV báo cáo, khách có một đơn mở và một đơn đóng, khách có đơn mở với Chủ cơ sở khác, hồ sơ không có số, Quản trị viên vẫn thấy đủ
- [X] T013 [US2] Bỏ số điện thoại khỏi `src/repositories/location.repository.ts` và `GetLocationOwnerResponseDto` trong `src/dtos/location/getLocations.dto.ts`; sửa ca ở `src/repositories/location.repository.spec.ts` đang chờ số của chủ phòng
- [X] T014 [US2] Thêm `owner`, `contactOpensAt` vào vé trong `src/services/booking.service.ts` và `src/dtos/booking.dto.ts`
- [X] T015 [US2] Áp dụng R2, R4, R5 trong `src/services/owner/owner-booking.service.ts`, `src/utils/customer-stats.util.ts`, `src/services/report.service.ts` (chỉ báo cáo của Chủ cơ sở); sửa ca ở `test/uc08-live-db.e2e-spec.ts` đang chờ số của khách không có đơn mở

**Checkpoint**: Không còn đường nào đọc được liên hệ ngoài FR-011.

## Phase 5: User Story 3 - Quản trị viên ẩn hỏi đáp (P2)

**Independent Test**: Kịch bản 8 trong [quickstart.md](quickstart.md).

- [X] T016 [US3] Viết ca live trong `test/uc15-host-qa-live-db.e2e-spec.ts`: ẩn, hiện, tìm kiếm, sai quyền, Chủ cơ sở sửa câu bị ẩn, trả lời và ẩn cùng lúc
- [X] T017 [US3] Tạo `src/controllers/admin/admin-question.controller.ts` và phần tương ứng trong `src/services/location-question.service.ts`, `src/repositories/location-question.repository.ts`

## Phase 6: Polish

- [X] T018 Chạy toàn bộ [quickstart.md](quickstart.md) và mọi bộ live có từ trước (SC-004)
- [X] T019 Cập nhật `docs/task.md`, `docs/usecase-audit.md`, `README.md`: route mới, thứ tự phát hành R11, việc cho từng client

## Dependencies

- 014 vào `develop` → Phase 1 → 2 → US1 → US2. US3 sau US1.
- T006 và T011 chạy song song được. Ca live cùng một file nên viết lần lượt.

## Implementation Strategy

MVP là US1. US2 không phát hành trước US1. Mỗi user story một commit, chạy unit và ca live của story đó trước khi sang story sau.
