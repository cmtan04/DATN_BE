# Tasks: Danh mục lỗi chung

**Input**: Design documents from `/specs/022-error-catalog/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/

**Tests**: Bắt buộc theo hiến pháp §V và quy tắc `[PASS]` của workspace. Viết trước phần cài đặt.

**Quy tắc chuyển đổi (T010–T018)**: giữ lớp exception, trạng thái và dữ liệu kèm; chỉ thay `new XException(câu)` bằng `appError(mã, tham số)`. Đọc diff từng tệp.

## Phase 1: Setup

- [ ] T001 Rebase nhánh trên `origin/develop` mới nhất
- [ ] T002 Ghi số liệu gốc sau rebase: số lệnh tạo exception theo từng lớp trong `src/` và kết quả `npm test`, để so ở T027

## Phase 2: Foundational

- [ ] T003 Viết kiểm thử cho danh mục và `appError` trong `src/common/errors/app-error.spec.ts`: đúng lớp theo trạng thái, chèn tham số, giữ dữ liệu kèm và `cause`, thiếu tham số thì lỗi, mọi câu không trống và có dấu tiếng Việt (FR-002, FR-004, FR-005; data-model.md "Mục lỗi")
- [ ] T004 Tạo `ERRORS` và `ErrorCode` trong `src/common/errors/error-catalog.ts`, gồm mã cho mọi lỗi hiện có (FR-003; data-model.md "Mục lỗi")
- [ ] T005 Tạo `appError()` trong `src/common/errors/app-error.ts` (FR-001; research R1)

- [ ] T032 Tạo hằng tùy chọn `ValidationPipe` trong `src/common/errors/validation-error.ts` với hành vi hiện tại và dùng trong `src/main.ts`, để T008 dùng được (research R4)

**Checkpoint**: T003 đạt.

## Phase 3: User Story 1 - Mọi câu báo lỗi đọc được (P1)

**Goal**: mọi lỗi nghiệp vụ và lỗi của khung có mã và câu tiếng Việt.

**Independent Test**: gọi các lỗi thường gặp, đọc `code` và `message`.

- [ ] T006 [US1] Viết kiểm thử filter trong `src/common/filters/app-exception.filter.spec.ts`: lỗi có mã đi qua nguyên vẹn; lỗi của khung theo bảng trong contracts/error-response.md; lỗi lạ trả câu chung và ghi lỗi gốc; lỗi có `statusCode` 413 giữ 413; phản hồi đã bắt đầu gửi thì không gửi lần hai; lỗi 4xx không ghi nhật ký; chuyển kiểm thử che tham số SQL từ `query-failed.filter.spec.ts` (FR-008, FR-009)
- [ ] T007 [US1] Tạo `src/common/filters/app-exception.filter.ts`, xóa `query-failed.filter.ts` và kiểm thử cũ, đổi `APP_FILTER` trong `src/app.module.ts` (FR-001, FR-008, FR-009; research R3)
- [ ] T008 [US1] Viết E2E mock trong `test/uc22-error-catalog.e2e-spec.ts` cho US1 và US2 theo quickstart.md, đăng ký `AppExceptionFilter` thật và dùng chung tùy chọn `ValidationPipe` với `main.ts` (phần US2 đạt sau T020)
- [ ] T009 [US1] Đổi `throttle.config.ts` để câu giới hạn tần suất lấy từ danh mục
- [ ] T010 [P] [US1] Chuyển `src/common/guards/role.guard.ts`, `src/common/jwt/jwt.guard.ts`, `jwt.strategy.ts`, `stream-auth.service.ts`
- [ ] T011 [P] [US1] Chuyển `src/services/auth.service.ts`, `OTP.service.ts`, `mail.service.ts`, `src/controllers/OTP.controller.ts`, `src/repositories/auth.repository.ts`; thêm kiểm thử trong `src/services/auth.service.spec.ts`: chỉ câu email chưa xác thực có cụm "xác thực"
- [ ] T012 [P] [US1] Chuyển `src/services/user.service.ts`, `src/services/admin/owner.service.ts`, `admin-user.service.ts`
- [ ] T013 [P] [US1] Chuyển `src/services/location.service.ts`, `src/services/owner/location.service.ts`, `src/services/admin/location.service.ts`, `location-unlock.service.ts`, `src/repositories/location.repository.ts`, `service.repository.ts`
- [ ] T014 [P] [US1] Chuyển `src/services/booking.service.ts` (giữ `processedAt`), `booking-closure.service.ts`, `src/services/owner/owner-booking.service.ts`, `src/services/admin/admin-booking.service.ts`, `src/repositories/booking.repository.ts`, `src/utils/date.util.ts`
- [ ] T015 [P] [US1] Chuyển `src/services/bookingProcess.service.ts` (trừ cấu hình URL, xem T022), `payment.service.ts`, `payment-pricing.service.ts`, `src/controllers/bookingProcess.controller.ts`
- [ ] T016 [P] [US1] Chuyển `src/services/bank-transfer.service.ts`, `payout.service.ts`
- [ ] T017 [P] [US1] Chuyển `src/services/location-review.service.ts`, `location-question.service.ts`, `src/services/admin/admin-moderation.service.ts`
- [ ] T018 [P] [US1] Chuyển `src/services/notification.service.ts`, `src/controllers/notification.controller.ts`, `cloudinary.controller.ts`, `src/utils/report-period.util.ts`

**Checkpoint**: `npm test` đạt; chỉ sửa kiểm thử đang so câu chữ cũ.

## Phase 4: User Story 2 - Lỗi nhập liệu theo trường (P1)

**Goal**: phản hồi có `errors[]` tiếng Việt.

**Independent Test**: gửi biểu mẫu có hai trường sai.

- [ ] T019 [US2] Viết kiểm thử trong `src/common/errors/validation-error.spec.ts`: nhiều trường, trường lồng trong danh sách, mục sai trong danh sách, giữ câu riêng, bỏ câu trùng, đủ các mẫu câu mặc định và biến thể `Length` ở research R4, giữ đúng giới hạn, mọi quy tắc đang dùng trong `src/dtos` đều có câu tiếng Việt (FR-006, FR-007)
- [ ] T020 [US2] Thêm `exceptionFactory` và bảng nhãn trường vào tùy chọn dùng chung trong `src/common/errors/validation-error.ts` (research R4; data-model.md "Phản hồi lỗi")
- [ ] T021 [US2] Sửa câu riêng tiếng Anh hoặc không dấu trong `src/common/validators/validators.ts`, `src/dtos/booking.dto.ts`, `src/dtos/dateRange.dto.ts`, `src/dtos/location/createLocation.dto.ts`

## Phase 5: User Story 3 - Không lộ chi tiết kỹ thuật (P1)

**Goal**: câu gốc chỉ có trong nhật ký.

**Independent Test**: giả lập lỗi PayOS và Cloudinary.

- [ ] T022 [US3] Viết kiểm thử rồi chuyển `src/services/payos.service.ts` và phần cấu hình URL trong `src/services/bookingProcess.service.ts`: giữ lớp và trạng thái, trả câu chung, ghi câu gốc vào nhật ký (FR-008, FR-011)
- [ ] T023 [US3] Viết kiểm thử rồi chuyển `src/services/cloudinary.service.ts`, thêm `Logger` cho lỗi tải lên, xóa và thiếu cấu hình (FR-008)

- [ ] T031 [US3] Viết kiểm thử rồi xử lý lỗi sau khi luồng SSE đã mở trong `src/controllers/notification.controller.ts` (FR-004, FR-008, FR-009; research R8): lỗi thu hồi phiên đi qua nguyên vẹn, lỗi truy vấn trả câu chung và nhật ký không có tham số, luồng đóng lại. Làm sau T018.

## Phase 6: User Story 4 - Ứng dụng cũ không bị ảnh hưởng (P1)

**Goal**: phần phản hồi cũ không đổi.

**Independent Test**: so phản hồi cũ và mới của cùng một lỗi.

- [ ] T024 [US4] Thêm kiểm thử tương thích trong `test/uc22-error-catalog.e2e-spec.ts`: `statusCode`, `error`, kiểu của `message`, `processedAt` (FR-010)
- [ ] T025 [US4] Chạy các kiểm thử đang phụ thuộc lớp exception của hủy đơn khi khóa địa điểm và đóng liên kết PayOS; bổ sung ca còn thiếu trong `src/services/bookingProcess.service.spec.ts` (FR-011)

## Phase 7: User Story 5 - Lỗi mới luôn qua danh mục (P2)

**Goal**: lint chặn lỗi viết trực tiếp.

**Independent Test**: thêm thử một dòng vi phạm rồi chạy lint.

- [ ] T026 [US5] Thêm luật `no-restricted-syntax` vào `eslint.config.mjs` (tệp bảo vệ, cần duyệt ở GATE 2; research R6) và thử theo quickstart.md (FR-012)

## Phase 8: Polish

- [ ] T027 So số lỗi theo từng lớp và trạng thái với T002, giải thích mọi khác biệt
- [ ] T028 Tạo `src/common/errors/error-response.dto.ts` và gắn `addGlobalResponse` trong `src/swagger.config.ts` (FR-013)
- [ ] T029 Chạy `npm test`, `npm run test:e2e` (gồm live với MySQL, dọn sạch dữ liệu `e2e-*`), `npm run lint`, `npm run build`
- [ ] T030 Cập nhật `docs/usecase-audit.md` và `docs/task.md`, đặt `NEXT -> cms-datn`

## Dependencies & Execution Order

- Phase 2 chặn mọi phase sau.
- US1: T006 → T007; T010–T018 độc lập nhau, đều cần T004 và T005.
- US2 và US3 cần Phase 2, độc lập với US1 trừ T031 (sau T007 và T018). T015 và T022 cùng sửa `bookingProcess.service.ts`, làm lần lượt.
- US4 sau US1, US2, US3. US5 sau khi hết lệnh tạo exception trực tiếp.
- Phase 8 sau cùng.

## Parallel Example: User Story 1

T010 đến T018 sửa các tệp khác nhau. Danh mục (T004) phải xong trước để không cùng sửa một tệp.

## Implementation Strategy

1. Phase 2 và US1: đã giải quyết phần lớn câu tiếng Anh.
2. US2, US3: phủ nốt lỗi nhập liệu và lỗi kỹ thuật.
3. US4, US5 và Phase 8: chứng minh tương thích và chặn tái phát.
