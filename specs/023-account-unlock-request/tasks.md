# Tasks: Yêu cầu mở khóa tài khoản

**Input**: Design documents from `/specs/023-account-unlock-request/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/account-unlock-api.md](contracts/account-unlock-api.md)

**Tests**: Bắt buộc theo hiến pháp mục V và quy tắc DATN. Viết test trước, thấy thất bại, rồi mới viết code. Giữ và commit test.

## Phase 1: Setup

- [X] T001 Chạy build, lint, unit, mocked E2E và live `uc01|uc09|uc17|uc19|backend-review` làm mốc, theo `specs/023-account-unlock-request/quickstart.md`
- [X] T002 Chạy `/speckit-constitution` để sửa mục IV trong `.specify/memory/constitution.md` từ 26 lên 27 bảng (C-02), sau khi được duyệt

## Phase 2: Foundational

- [X] T003 Tạo `test/uc23-account-unlock-live-db.e2e-spec.ts` với schema tạm và ca migration xuống, lên, chạy lại khi đứt giữa chừng (kịch bản 14)
- [X] T004 Thêm cột vào `src/entities/user/user_default.entity.ts`, tạo `src/entities/user/account_unlock_request.entity.ts` và `src/migrations/1798934400000-account-unlock-request.ts`, đăng ký trong `src/data-source.ts`, theo `data-model.md`: `TBUserDefault.lockReason`, `TBUserDefault.lockedAt`, `TBAccountUnlockRequest.userId`, `TBAccountUnlockRequest.message`, `TBAccountUnlockRequest.status`, `TBAccountUnlockRequest.rejectReason`, `TBAccountUnlockRequest.decidedBy`, `TBAccountUnlockRequest.decidedAt`

**Checkpoint**: Migration lên và xuống được trên schema tạm.

## Phase 3: User Story 1 - Biết vì sao tài khoản bị khóa (P1) 🎯 MVP

**Independent Test**: Kịch bản 1, 2 (phần đăng nhập), 3, 9 (phần lý do), 15 trong [quickstart.md](quickstart.md).

- [X] T005 [US1] Thêm ca hỏng: lý do bắt buộc khi khóa, trạng thái khác vẫn cho trống nhưng từ chối 501 ký tự và giá trị không phải chuỗi như `0` (R7) vào `src/dtos/input-rules.dto.spec.ts`; `lock` khi đúng mật khẩu và không có khi sai hoặc email chưa xác thực vào `src/services/auth.service.spec.ts`; ghi, giữ, xóa lý do và không báo khi trạng thái không đổi vào `src/services/admin/admin-user.service.spec.ts`; 4 kịch bản US1, tự khóa mình vẫn bị chặn, phiên cũ bị hủy (FR-014), hồ sơ và danh sách không lộ trường mới vào `test/uc23-account-unlock-live-db.e2e-spec.ts`
- [X] T006 [US1] Bắt buộc `reason` khi `status` là `BLOCKED` trong `src/dtos/admin/user.dto.ts` (FR-001, R7); ghi và xóa `TBUserDefault.lockReason`, `TBUserDefault.lockedAt` theo `data-model.md`, bỏ qua khi trạng thái không đổi, giao dịch `READ COMMITTED` (R4) trong `src/services/admin/admin-user.service.ts` (FR-015, R5, R6)
- [X] T007 [US1] Trả `lock` (với `unlockRequest: null`) ở nhánh bị khóa của `signIn`, chỉ khi email đã xác thực (R1), trong `src/services/auth.service.ts`; tách phần so mật khẩu thành một hàm riêng dùng lại được (FR-002, FR-003, R2); mô tả `lock` trong Swagger ở `src/controllers/auth.controller.ts`
- [X] T008 [US1] Sửa ca cũ trái FR-001 và FR-015: `test/backend-review-live-db.e2e-spec.ts` thêm lý do khóa; `test/uc09-live-db.e2e-spec.ts` thêm lý do ở ca tự khóa mình và kiểm mã `USER_CANNOT_CHANGE_SELF`; `test/uc19-notification-audience-live-db.e2e-spec.ts` đặt `status = 2` bằng SQL ngay trước 2 lệnh mở khóa đang có, không khóa qua API vì sẽ đóng luồng SSE và tạo thêm thông báo

**Checkpoint**: US1 dùng được riêng; `unlockRequest` là `null` cho tới US2.

## Phase 4: User Story 2 - Gửi yêu cầu mở khóa tài khoản (P1)

**Independent Test**: Kịch bản 2, 4, 4b, 4c, 12 trong [quickstart.md](quickstart.md).

- [X] T009 [US2] Thêm ca kiểm email, lời nhắn vào `src/dtos/input-rules.dto.spec.ts`; thêm ca live hỏng vào `test/uc23-account-unlock-live-db.e2e-spec.ts`: 8 kịch bản US2, trùng `id` với yêu cầu địa điểm (kịch bản 4b), email chưa xác thực (kịch bản 4c), 10 lượt cùng lúc (SC-002), so phản hồi sai mật khẩu giống hệt nhau (SC-004), Quản trị viên bị khóa gửi được, đặt lại mật khẩu rồi gửi; thêm ca giới hạn 10 lần/phút cho API mới vào `test/throttle.e2e-spec.ts` (FR-007)
- [X] T010 [US2] Thêm `ACCOUNT_UNLOCK_REQUESTED` vào `src/assets/enum/notification.enum.ts`, `eventKey` theo R9, `UNLOCK_ACCOUNT_NOT_LOCKED` vào `src/common/errors/error-catalog.ts`; tạo `src/dtos/account-unlock.dto.ts`, `src/repositories/account-unlock.repository.ts`, `src/services/account-unlock.service.ts`, `src/modules/account-unlock.module.ts`; ghi `TBAccountUnlockRequest.userId`, `TBAccountUnlockRequest.message`, `TBAccountUnlockRequest.status` theo `data-model.md` và R4 (FR-005, FR-006, FR-008)
- [X] T011 [US2] Thêm `POST /auth/unlock-requests` với `CredentialThrottle` vào `src/controllers/auth.controller.ts` và hàm gửi vào `src/services/auth.service.ts`; điền `unlockRequest` của lần khóa hiện tại khi đăng nhập (R5); từ chối tài khoản chưa xác thực email (R1); import module trong `src/modules/auth.module.ts`; thêm phụ thuộc mới vào `test/uc01-account.e2e-spec.ts` và `src/services/auth.service.spec.ts` (FR-002, FR-004, FR-007)

**Checkpoint**: Người bị khóa gửi được và thấy yêu cầu đang chờ.

## Phase 5: User Story 3 - Quản trị viên xử lý yêu cầu (P1)

**Independent Test**: Kịch bản 5, 6, 7, 8, 9, 10, 11, 13 trong [quickstart.md](quickstart.md).

- [X] T012 [US3] Thêm ca kiểm lý do từ chối, bộ lọc vào `src/dtos/input-rules.dto.spec.ts`; thêm ca live hỏng vào `test/uc23-account-unlock-live-db.e2e-spec.ts`: 5 kịch bản US3, tìm theo từng trường, phân trang, `pendingCount`, sai vai trò và audience (FR-016), người và thời điểm xử lý (FR-012), mở khóa cùng lúc với gửi và với từ chối (SC-003), số email (SC-005), SMTP lỗi, ngừng hoạt động, mở khóa không có yêu cầu
- [X] T013 [US3] Thêm danh sách, từ chối, chấp nhận vào `src/repositories/account-unlock.repository.ts` và `src/services/account-unlock.service.ts`; ghi `TBAccountUnlockRequest.rejectReason`, `TBAccountUnlockRequest.decidedBy`, `TBAccountUnlockRequest.decidedAt` theo `data-model.md`, khóa tài khoản trước (R4), gửi email qua `TransactionEmailService` (R8); tạo `src/controllers/admin/admin-account-unlock.controller.ts`, đăng ký trong `src/modules/account-unlock.module.ts` (FR-009, FR-011, FR-012, FR-013, FR-016)
- [X] T014 [US3] Đóng yêu cầu đang chờ khi tài khoản rời `BLOCKED` trong `src/services/admin/admin-user.service.ts`; import module trong `src/modules/admin.module.ts`; thêm phụ thuộc mới vào `src/services/admin/admin-user.service.spec.ts` (FR-010, FR-013)

**Checkpoint**: Live `uc09`, `uc17` vẫn đạt.

## Phase 6: Polish & Cross-Cutting

- [X] T015 [P] Dẫn `specs/001-uc01-account-management/contracts/uc01-auth-user-otp.md` và `specs/009-uc09-admin-users-owners/contracts/uc09-admin-users-owners.md` sang contract mới
- [X] T016 Chạy đủ lệnh trong `specs/023-account-unlock-request/quickstart.md`, gồm toàn bộ live; cập nhật `docs/task.md` (thêm `NEXT -> cms-datn`), `docs/usecase-audit.md`

## Dependencies

T001 → T002 → T003 → T004 → T005 → T006 → T007 → T008 → T009 → T010 → T011 → T012 → T013 → T014 → T016. T015 làm lúc nào cũng được.

## Parallel Example

Các story cùng sửa `test/uc23-account-unlock-live-db.e2e-spec.ts` và `src/services/auth.service.ts` nên làm lần lượt; chỉ T015 chạy song song được với mọi việc khác.

## Implementation Strategy

MVP là US1: người bị khóa biết lý do. US2 và US3 phải ra cùng nhau vì gửi mà không ai xử lý thì vô ích.
