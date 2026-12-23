# Tasks: Bổ sung phần backend còn thiếu cho giao diện CMS và mobile hiện tại

**Input**: Design documents from `/specs/014-cms-ui-gaps/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/ui-gaps-api.md](contracts/ui-gaps-api.md)

**Tests**: Bắt buộc theo hiến pháp mục V và quy tắc DATN. Viết test trước, thấy thất bại, rồi mới viết code. Giữ và commit test.

## Phase 1: Setup

- [X] T001 Rebase nhánh `014-cms-ui-gaps` lên `origin/develop`; chạy build, lint, unit, mocked E2E làm mốc so sánh, theo `specs/014-cms-ui-gaps/quickstart.md`

## Phase 2: Foundational

- [X] T002 Thêm cột theo `data-model.md`: `tb_service.isActive`, `tb_service.icon` vào `src/entities/service.entity.ts`; `tb_location_type.isActive` vào `src/entities/location/location_type.entity.ts`
- [X] T003 Tạo `src/migrations/1798502400000-catalog-status.ts` theo `data-model.md` mục Migration; sửa `test/backend-review-live-db.e2e-spec.ts` (hai chỗ, kèm danh sách migration của ca đầu), `test/uc12-bank-transfer-live-db.e2e-spec.ts`, `test/uc13-booking-closure-live-db.e2e-spec.ts` để hoàn tác tới migration cần theo tên
- [X] T004 Tạo `test/uc14-ui-gaps-live-db.e2e-spec.ts` với schema tạm, tài khoản `e2e-*`, theo mẫu `test/uc10-live-db.e2e-spec.ts`; ca migration `up`, `down`, `up` và dữ liệu cũ đang bật (FR-004)

**Checkpoint**: Migration chạy hai chiều trên schema tạm, build đạt.

## Phase 3: User Story 1 - Danh mục tiện ích và loại hình (P1) 🎯 MVP

**Independent Test**: Kịch bản 1–5 trong [quickstart.md](quickstart.md).

- [X] T005 [US1] Viết ca live trong `test/uc14-ui-gaps-live-db.e2e-spec.ts`: sửa, bật/tắt, xóa, trùng tên khi tạo và khi đổi, kể cả với mục đã tắt, hai lần đổi tên cùng lúc, xóa khi đang dùng, xóa đồng thời với gắn, biểu tượng khi tạo và sửa, biểu tượng sai và `null`, phản hồi sửa đủ trường cho cả loại hình, body rỗng, tên trống và quá dài, sai quyền (Owner, khách, không token), mục đã tắt vẫn trong danh sách
- [X] T006 [US1] Viết ca live cho địa điểm trong `test/uc14-ui-gaps-live-db.e2e-spec.ts`: ẩn ở chi tiết và bộ lọc, bật lại sau khi Chủ cơ sở đã sửa, từ chối gắn mới khi tạo và khi sửa, lưu được khi đang dùng sẵn, loại hình đã tắt không đổi địa điểm cũ và vẫn đặt được
- [X] T007 [US1] Thêm `UpdateServiceRequestDto`, `icon` và `isActive` vào `src/dtos/service/service.dto.ts` theo ràng buộc của `data-model.md` cho `tb_service.name`, `tb_service.icon`, `tb_service.isActive`; xóa `AdminUpdateServiceDto` khỏi `src/dtos/admin/moderation.dto.ts`
- [X] T008 [US1] Thêm sửa và xóa theo R2, R3 vào `src/repositories/service.repository.ts`, `src/services/service.service.ts`, `src/controllers/service.controller.ts`, kèm mô tả Swagger; xóa hàm `createServices` không dùng; sửa ca tạo đồng thời trong `test/backend-review-live-db.e2e-spec.ts` thành một `201`, còn lại `409`
- [X] T009 [US1] Trả và nhận `tb_location_type.isActive` (`data-model.md`) trong `src/dtos/location/getLocations.dto.ts`, `src/dtos/admin/moderation.dto.ts`, `src/repositories/location.repository.ts`; `updateLocationType` trong `src/services/admin/admin-moderation.service.ts` chỉ chép trường khác `undefined`
- [X] T010 [US1] Sửa `src/repositories/location.repository.ts` theo R3, R4, R5: hàm kiểm tra chung cho tạo và sửa, giữ liên kết đã tắt, ẩn ở chi tiết và bộ lọc

**Checkpoint**: Mọi nút trên màn danh mục CMS hoạt động.

## Phase 4: User Story 2 - Khoản hoàn tiền (P1)

**Independent Test**: Kịch bản 6 trong [quickstart.md](quickstart.md).

- [X] T011 [P] [US2] Viết ca unit cho `refundCheckInAt` trong `src/utils/refund.util.spec.ts` (theo giờ, theo đêm, theo đêm có `startTime` lệch), rồi tách hàm trong `src/utils/refund.util.ts`; `calculateRefundPercentage` giữ nguyên chữ ký và kết quả: có `startTime` thì coi là đơn theo giờ, không có thì theo đêm
- [X] T012 [US2] Viết ca live trong `test/uc14-ui-gaps-live-db.e2e-spec.ts`: tìm theo từng trường của FR-009, ký tự `%` và `_`, kết hợp trạng thái, sắp hai chiều qua nhiều trang có số tiền bằng nhau, `cancelledAt` trống, tham số sai
- [X] T013 [US2] Thêm tham số vào `src/dtos/admin/moderation.dto.ts` và sửa `getRefunds` trong `src/services/admin/admin-moderation.service.ts` theo R6

**Checkpoint**: Tìm được mọi khoản hoàn.

## Phase 5: User Story 3 - Trạng thái địa điểm (P2)

**Independent Test**: Kịch bản 7 trong [quickstart.md](quickstart.md).

- [X] T014 [US3] Viết ca live trong `test/uc14-ui-gaps-live-db.e2e-spec.ts`: ba trạng thái ở hai vai trò, vừa khóa vừa không hoạt động, `status` ở route công khai, giá trị sai, các trường mới của FR-014
- [X] T015 [US3] Thêm `ManagedLocationsQueryDto` vào `src/dtos/location/getLocations.dto.ts` và dùng trong `src/controllers/{admin,owner}/location.controller.ts`, `src/services/{admin,owner}/location.service.ts`, `src/repositories/location.repository.ts` theo R7; thêm trường FR-014 vào `getAdminLocations`

## Phase 6: User Story 4 - Sắp xếp người dùng (P3)

**Independent Test**: Kịch bản 8 trong [quickstart.md](quickstart.md).

- [X] T016 [US4] Viết ca live hai chiều và mặc định trong `test/uc14-ui-gaps-live-db.e2e-spec.ts`, rồi thêm `sortOrder` vào `src/dtos/admin/user.dto.ts` và `src/services/admin/admin-user.service.ts`

## Phase 7: User Story 5 - Số lượt đánh giá (P3)

**Independent Test**: Kịch bản 9 trong [quickstart.md](quickstart.md).

- [X] T017 [US5] Viết ca live trong `test/uc14-ui-gaps-live-db.e2e-spec.ts` (có, ẩn, xóa, chưa có đánh giá), rồi thêm `reviewCount` vào `src/dtos/location/getLocations.dto.ts` và bốn hàm `getLocations`, `getLocationDetail`, `findRelatedLocations`, `getAdminLocations` của `src/repositories/location.repository.ts` theo R9; ca live phủ cả năm route, sửa mock trong `src/repositories/location.repository.spec.ts`

## Phase 8: Polish

- [X] T018 Chạy toàn bộ [quickstart.md](quickstart.md) và mọi bộ live có từ trước (FR-017, SC-005)
- [X] T019 Cập nhật `docs/task.md`, `docs/usecase-audit.md`, `README.md` nếu có liệt kê route; ghi cách chạy migration và việc cho client

## Dependencies

- Phase 1 → 2 → các user story. US1 trước US3 và US5 vì cùng sửa `src/repositories/location.repository.ts`. US2, US4 độc lập sau Phase 2.
- T011 chạy song song được; các ca live cùng một file nên viết lần lượt.

## Implementation Strategy

MVP là US1. Mỗi user story một commit, chạy unit và ca live của story đó trước khi sang story sau.
