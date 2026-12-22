# Tasks: Khớp nghiệp vụ với SRS và chi trả phí hủy cho Chủ cơ sở

**Input**: Design documents from `/specs/011-srs-alignment/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/srs-alignment-api.md](contracts/srs-alignment-api.md)

**Tests**: Bắt buộc theo hiến pháp mục V và quy tắc DATN. Viết test trước, thấy test thất bại, rồi mới viết code. Giữ và commit test.

## Phase 1: Setup

- [ ] T001 Nâng `.specify/memory/constitution.md` lên 1.1.0: mục IV từ 21 lên 23 bảng, nêu hai bảng mới và ngày sửa (cần duyệt ở Gate 2, chặn T003 và T004)

## Phase 2: Foundational

- [ ] T002 Thêm `PayoutStatus` vào `src/assets/enum/payment.enum.ts` và năm loại thông báo vào `src/assets/enum/notification.enum.ts` theo `data-model.md` mục Enum
- [ ] T003 [P] Tạo `src/entities/owner_bank_account.entity.ts` theo `data-model.md` `tb_owner_bank_account.ownerId`, `tb_owner_bank_account.bankBin`, `tb_owner_bank_account.accountNumber`, `tb_owner_bank_account.accountHolder`, `tb_owner_bank_account.changedAt`
- [ ] T004 [P] Tạo `src/entities/owner_payout.entity.ts` theo `data-model.md` `tb_owner_payout.bookingId`, `tb_owner_payout.ownerId`, `tb_owner_payout.amount`, `tb_owner_payout.status`, `tb_owner_payout.claimVersion`, `tb_owner_payout.claimedBy`, `tb_owner_payout.claimedAt`, `tb_owner_payout.bankBin`, `tb_owner_payout.accountNumber`, `tb_owner_payout.accountHolder`, `tb_owner_payout.transferReference`, `tb_owner_payout.paidBy`, `tb_owner_payout.paidAt`, `tb_owner_payout.history`
- [ ] T005 Thêm `data-model.md` `tb_booking.cancelledAt` vào `src/entities/booking.entity.ts`, ghi giá trị trong `updateBookingStatus` của `src/services/booking.service.ts`, và đăng ký hai entity mới trong `src/data-source.ts`
- [ ] T006 Tạo `src/migrations/1797984000000-srs-alignment-owner-payout.ts`: hai bảng, cột `cancelledAt`, sửa payment kẹt theo `data-model.md` mục Dữ liệu cũ; kiểm tra up/down/up trên schema tạm
- [ ] T007 [P] Thêm các loại thông báo mới vào `pushTypes` trong `src/services/notification-push.service.ts`, kèm ca kiểm thử trong spec cùng thư mục
- [ ] T008 Tạo `src/services/transaction-email.service.ts` cùng spec: nghe sự kiện sau commit, escape HTML, nuốt lỗi gửi và không ghi số tài khoản ra log; đăng ký trong `src/modules/notification-data.module.ts` theo R12

**Checkpoint**: Migration chạy được hai chiều, build đạt.

## Phase 3: User Story 1 - Nhận phòng đúng ngày (P1) 🎯 MVP

**Independent Test**: Kịch bản 1 trong [quickstart.md](quickstart.md).

- [ ] T009 [P] [US1] Viết test cho khung nhận phòng trong `src/utils/date.util.spec.ts`: đêm, theo giờ, qua nửa đêm, máy chủ chạy UTC, đúng biên đầu và cuối
- [ ] T010 [US1] Viết hàm `getCheckInWindow` trong `src/utils/date.util.ts` theo R7
- [ ] T011 [US1] Viết ca thất bại trong `test/uc05-live-db.e2e-spec.ts`: ngày mai, hết giờ, nhận lại, đơn đã hủy, thông báo duy nhất khi hai người cùng nhận
- [ ] T012 [US1] Sửa `checkInBooking` trong `src/services/booking.service.ts`: khung giờ, `409` kèm `processedAt`, thông báo `BOOKING_CHECKED_IN` có push theo R11

## Phase 4: User Story 4 - Kết quả hoàn tiền (P1)

**Independent Test**: Kịch bản 3 trong [quickstart.md](quickstart.md).

- [ ] T013 [P] [US4] Viết ca trong `src/services/admin/admin-moderation.service.spec.ts` và `test/uc10-live-db.e2e-spec.ts`: hoàn tất, từ chối, thiếu lý do, email lỗi
- [ ] T014 [US4] Bắt buộc `adminNote` khi từ chối trong `src/dtos/admin/moderation.dto.ts`
- [ ] T015 [US4] Sửa `updateRefundStatus` trong `src/services/admin/admin-moderation.service.ts`: payment về `PAID` khi từ chối mà không đổi `paidAt` (R6), thông báo `REFUND_DECIDED` có push, sự kiện email kèm Zalo
- [ ] T016 [US4] Trả `refundRejectReason` và `supportZalo` qua `src/repositories/booking.repository.ts`, `src/services/booking.service.ts`, `src/dtos/booking.dto.ts`

## Phase 5: User Story 6 - Tài khoản nhận tiền (P2)

**Independent Test**: Khai báo, đổi, sai mật khẩu, trùng lần đầu; kịch bản 8 trong [quickstart.md](quickstart.md).

- [ ] T017 [P] [US6] Tạo `src/dtos/payout.dto.ts` với kiểm tra dữ liệu cho `data-model.md` `tb_owner_bank_account.bankBin`, `tb_owner_bank_account.accountNumber`, `tb_owner_bank_account.accountHolder`, và các body `confirm`, `release` theo `data-model.md` `tb_owner_payout.claimVersion`, `tb_owner_payout.transferReference`; `release` bắt buộc `reason` và `notTransferred = true`
- [ ] T018 [US6] Viết ca trong `test/uc11-payout-live-db.e2e-spec.ts`: khai báo, che số, sai mật khẩu giữ tài khoản cũ, sai vai trò, email gửi một lần, `processingPayouts` đúng, Quản trị viên đang giữ nhận cảnh báo, số đầy đủ không có trong thông báo, email và log
- [ ] T019 [US6] Tạo `src/services/payout.service.ts` với `getBankAccount` và `setBankAccount` theo R2: kiểm tra mật khẩu trước giao dịch, khóa dòng, đếm khoản đang chuyển, cảnh báo Quản trị viên đang xử lý
- [ ] T020 [US6] Tạo `src/controllers/owner/owner-payout.controller.ts` với `GET/PUT /owner/bank-account` (`CredentialThrottle`) và đăng ký trong `src/modules/owner.module.ts`

## Phase 6: User Story 7 - Chi trả phí hủy (P2)

**Independent Test**: Kịch bản 5, 6, 8, 10 trong [quickstart.md](quickstart.md).

- [ ] T021 [P] [US7] Viết test chia phí hủy lẻ đồng trong `src/utils/refund.util.spec.ts`
- [ ] T022 [US7] Viết hàm `splitCancellationFee` trong `src/utils/refund.util.ts` theo R5
- [ ] T023 [US7] Viết ca trong `test/uc11-payout-live-db.e2e-spec.ts`: hủy trước 80, 30 và 10 giờ; hủy lặp; 20 người `claim` song song; một người `claim` lặp; 50 lượt đua với đổi tài khoản; `claimVersion` cũ; người khác xác nhận; người giữ bị khóa; chưa có tài khoản; gửi lại `claim` và `confirm`; mã giao dịch trùng; lịch sử còn nguyên sau `release`; người không giữ không thấy số đầy đủ; Chủ cơ sở nhận thông báo đã chuyển
- [ ] T024 [US7] Tạo khoản chi trả trong `cancelLocked` của `src/services/bookingProcess.service.ts`, cùng giao dịch, `history` là `[]`, kèm thông báo `OWNER_PAYOUT` nhắc thêm tài khoản nếu thiếu; đăng ký entity trong `src/modules/bookingProcess.module.ts`
- [ ] T025 [US7] Thêm `claim`, `confirm`, `release`, danh sách và chi tiết vào `src/services/payout.service.ts` theo R1–R4 và bảng chuyển trạng thái trong `data-model.md`; `confirm` gửi `OWNER_PAYOUT` có push cho Chủ cơ sở
- [ ] T026 [US7] Tạo `src/controllers/admin/admin-payout.controller.ts`, thêm `GET /owner/payouts` vào `src/controllers/owner/owner-payout.controller.ts`, đăng ký trong `src/modules/admin.module.ts`

## Phase 7: User Story 3 - Doanh thu và lấp đầy (P1)

Đặt sau US7 vì doanh thu có phần phí hủy được chia.

**Independent Test**: Kịch bản 2, 9 trong [quickstart.md](quickstart.md).

- [ ] T027 [P] [US3] Viết `src/services/report.service.spec.ts`: ranh giới kỳ UTC+7, chuỗi liên tục, trần số phòng, đổi sang tháng, kỳ sai
- [ ] T028 [US3] Viết ca trong `test/uc08-live-db.e2e-spec.ts` so với số tính tay cho Chủ cơ sở, Quản trị viên và tệp xuất, kể cả kỳ rỗng, lọc địa điểm, địa điểm chỉ có phí hủy, dòng cũ thiếu `paidAt`, payment chưa trả hoặc hết hạn không được tính, và thời gian chạy với 5.000 đơn
- [ ] T029 [US3] Kiểm tra kỳ và đặt mặc định tháng hiện tại, cập nhật kiểu trả về trong `src/dtos/report.dto.ts`
- [ ] T030 [US3] Viết lại phần Chủ cơ sở trong `src/services/report.service.ts` theo R8
- [ ] T031 [US3] Viết lại phần Quản trị viên trong `src/services/report.service.ts` theo R8, thêm `pendingQueues.ownerPayouts`

## Phase 8: User Story 2 - Trả phòng và mời đánh giá (P2)

**Independent Test**: Trả phòng một đơn, khách nhận đúng một thông báo.

- [ ] T032 [US2] Viết ca trong `test/uc05-live-db.e2e-spec.ts`: một thông báo, trạng thái sai không gửi
- [ ] T033 [US2] Gửi `BOOKING_COMPLETED` có push và lời mời đánh giá trong `completeBooking` của `src/services/booking.service.ts` theo R11

## Phase 9: User Story 5 - Địa chỉ và số phòng (P2)

**Independent Test**: Kịch bản 4, 7 trong [quickstart.md](quickstart.md).

- [ ] T034 [US5] Viết ca trong `test/uc07-live-db.e2e-spec.ts`: payload CMS hiện tại, tìm theo địa chỉ mới, đơn khác ngày, đơn trùng giờ, giảm phòng đua với đặt phòng, lưu dở dang
- [ ] T035 [US5] Trả đủ trường cho màn hình sửa trong `getLocations` của `src/repositories/location.repository.ts` và `src/dtos/location/getLocations.dto.ts` (FR-030); phải xong trước T038
- [ ] T036 [US5] Thêm `address` vào `src/dtos/location/updateLocation.dto.ts`, dùng lại `CreateLocationAddressRequestDto`, xử lý khối thiếu trường theo R9
- [ ] T037 [US5] Tách phép quét đỉnh trong `src/repositories/booking.repository.ts` thành hàm thuần `peakRooms` ở `src/utils/date.util.ts`, giữ nguyên hành vi, có test
- [ ] T038 [US5] Đặt `READ COMMITTED` trong `src/services/owner/location.service.ts`; sửa `updateOwnerLocation` trong `src/repositories/location.repository.ts` theo R9: khóa trước, cập nhật địa chỉ và `normalFullAddress`, tính số phòng tối thiểu

## Phase 10: Polish

- [ ] T039 [P] Cập nhật contract cũ trong `specs/005-*`, `specs/007-*`, `specs/008-*`, `specs/010-*` trỏ sang contract mới
- [ ] T040 [P] Cập nhật `docs/usecase-audit.md` và `docs/task.md`: bằng chứng, việc cần làm ở CMS, web, mobile, và biến `SUPPORT_ZALO` trong `README.md`
- [ ] T041 Chạy toàn bộ [quickstart.md](quickstart.md)

## Dependencies & Execution Order

- Phase 1 → Phase 2 → các story.
- US1, US4, US5, US6 độc lập với nhau. US2 dùng chung tệp với US1 nên làm sau. US7 cần US6. US3 cần US7.
- Tệp dùng chung, không làm song song: `booking.service.ts` (T005, T012, T016, T033), `payout.service.ts` (T019, T025), `report.service.ts` (T030, T031), `location.repository.ts` (T035, T038), `date.util.ts` (T010, T037), `owner-payout.controller.ts` (T020, T026).
- T002 xong trước T004 và T007.

## Parallel Example

```text
Phase 2, sau T001 và T002: T003, T004, T007
Test trước khi code: T009, T013, T021, T027
```

## Implementation Strategy

1. MVP: Phase 1–4, tức nhận phòng đúng ngày và kết quả hoàn tiền.
2. Tiếp theo: US6 rồi US7, sau đó US3.
3. Cuối cùng: US2, US5 và Polish. Commit sau mỗi story khi test đạt.
