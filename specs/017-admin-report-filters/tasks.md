# Tasks: Tài khoản mới và lọc theo loại hình, khu vực cho thống kê Admin

**Input**: Design documents from `/specs/017-admin-report-filters/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/admin-report-filters-api.md](contracts/admin-report-filters-api.md)

**Tests**: Bắt buộc theo hiến pháp mục V và quy tắc DATN. Viết test trước, thấy thất bại, rồi mới viết code. Giữ và commit test.

## Phase 1: Setup

- [ ] T001 Chạy build, lint, unit, mocked E2E và live `uc08` làm mốc, theo `specs/017-admin-report-filters/quickstart.md`

## Phase 2: Foundational

- [ ] T002 Thêm ca vào `src/dtos/input-rules.dto.spec.ts` rồi tạo `AdminReportQueryDto` trong `src/dtos/report.dto.ts` theo `data-model.md`: `AdminReportQueryDto.locationTypeId`, `AdminReportQueryDto.province`; dùng DTO này ở `src/controllers/admin/admin-report.controller.ts` (FR-010, R7)

**Checkpoint**: Dữ liệu vào được kiểm, chưa đổi số liệu.

## Phase 3: User Story 1 - Tài khoản mới (P1) 🎯 MVP

**Independent Test**: Kịch bản 1, 2 trong [quickstart.md](quickstart.md).

- [ ] T003 [US1] Thêm ca live hỏng vào `test/uc08-live-db.e2e-spec.ts`: 4 kịch bản US1, chưa xác thực, đăng ký thẳng làm chủ cơ sở (A-08), Quản trị viên, hồ sơ bị từ chối, hai hồ sơ cùng người, sát nửa đêm giờ Việt Nam. Đặt sau mọi ca cũ, không đổi số mong đợi của ca cũ (SC-003)
- [ ] T004 [US1] Thêm `newUsers`, `newOwners` vào `getAdminDashboard` trong `src/services/report.service.ts` theo R5, R6; sửa phần dựng giả của `src/services/report.service.spec.ts` cho truy vấn mới (FR-001, FR-002)

**Checkpoint**: US1 dùng được riêng.

## Phase 4: User Story 2 - Lọc theo loại hình và khu vực (P1)

**Independent Test**: Kịch bản 3, 4, 5, 6, 8 trong [quickstart.md](quickstart.md).

- [ ] T005 [US2] Thêm ca live hỏng vào `test/uc08-live-db.e2e-spec.ts`: 6 kịch bản US2 bằng số tính tay cho mọi trường của FR-004, FR-005; tổng các phần bằng toàn bộ (SC-001); ba API bằng nhau (SC-002); địa điểm đã xóa có trong tiền và số đơn nhưng không có trong đơn, khách gần đây; địa điểm chưa có loại; 5.000 đơn có bộ lọc dưới 1 giây (SC-004); Chủ cơ sở gửi tham số mới thì số không đổi (FR-008). Đặt sau mọi ca cũ vì thêm địa điểm làm đổi tỷ lệ lấp đầy của ca cũ; dùng lại dữ liệu của ca 5.000 đơn
- [ ] T006 [US2] Đổi bộ lọc thành danh sách id và dùng cho `sumMoney`, `sumPayouts`, `getAdminMoney`, `getAdminStats`, `getRecentBookings`, `getRecentCustomers`, `getAdminDashboard`, `getAdminOverviewReport`, `exportAdminReportCsv` trong `src/services/report.service.ts` theo R1, R2, R3, R9 (FR-003, FR-004, FR-005, FR-007)

**Checkpoint**: Ca UC-08 cũ đạt mà không sửa số mong đợi.

## Phase 5: User Story 3 - Danh sách tỉnh (P2)

**Independent Test**: Kịch bản 7 trong [quickstart.md](quickstart.md).

- [ ] T007 [US3] Thêm ca live hỏng vào `test/uc08-live-db.e2e-spec.ts`: không trùng, có thứ tự, bỏ tỉnh chỉ có địa điểm đã xóa, mỗi tỉnh lọc ra ít nhất một địa điểm, Chủ cơ sở nhận 403 (FR-006, FR-009)
- [ ] T008 [US3] Thêm `getProvinces` vào `src/services/report.service.ts` và `GET reports/provinces` vào `src/controllers/admin/admin-report.controller.ts` theo R4

## Phase 6: Polish & Cross-Cutting

- [ ] T009 [P] Dẫn `specs/008-uc08-reports-and-dashboard/contracts/uc08-reports-and-dashboard.md` và `specs/011-srs-alignment/contracts/srs-alignment-api.md` sang contract mới
- [ ] T010 Chạy đủ lệnh trong `specs/017-admin-report-filters/quickstart.md`, gồm live `uc08`, `uc13`, `uc15` vì cùng đọc báo cáo; cập nhật `docs/task.md`, `docs/usecase-audit.md`

## Dependencies

T001 → T002 → T003 → T004 → T005 → T006 → T007 → T008 → T010. T009 làm lúc nào cũng được. US1 không phụ thuộc US2, nhưng cùng sửa `report.service.ts` và một tệp test nên làm lần lượt.

## Implementation Strategy

MVP là US1. Mỗi story xong thì chạy lại toàn bộ live `uc08`, vì cách cộng doanh thu dùng chung với Chủ cơ sở.
