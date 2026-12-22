# Tasks: Hoàn cọc và chi trả tự động sau khi Quản trị viên duyệt

**Input**: Design documents from `/specs/012-auto-refund-payout/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/auto-transfer-api.md](contracts/auto-transfer-api.md)

**Tests**: Bắt buộc theo hiến pháp mục V và quy tắc DATN. Viết test trước, thấy thất bại, rồi mới viết code. Giữ và commit test. Mọi test thay `PAYOUT_GATEWAY` bằng bản giả.

## Phase 1: Setup

- [ ] T001 Nâng `.specify/memory/constitution.md` lên 1.2.0: mục IV từ 23 lên 24 bảng thêm `tb_bank_transfer`, mục Integrations thêm kênh chi payOS, mục I ghi `IPayoutGateway` và ngoại lệ TypeORM trực tiếp theo `plan.md` (cần duyệt ở Gate 2, chặn T004)
- [ ] T002 [P] Ghi ba biến `PAYOS_PAYOUT_CLIENT_ID`, `PAYOS_PAYOUT_API_KEY`, `PAYOS_PAYOUT_CHECKSUM_KEY` (không bắt buộc) và ghi chú khai báo IP vào `README.md`; không sửa `.env`

## Phase 2: Foundational

- [ ] T003 Thêm `RefundStatus.PROCESSING/MANUAL/FAILED/NEEDS_BANK_INFO`, `PayoutStatus.FAILED`, enum loại và trạng thái lệnh chi vào `src/assets/enum/payment.enum.ts`; thêm `TRANSFER_ALERT`, `REFUND_BANK_INFO_REQUIRED` vào `src/assets/enum/notification.enum.ts` và loại sau vào `pushTypes` của `src/services/notification-push.service.ts`, kèm ca trong `src/services/notification-push.service.spec.ts`
- [ ] T004 Tạo `src/entities/bank_transfer.entity.ts` theo `data-model.md` `tb_bank_transfer.kind`, `tb_bank_transfer.sourceId`, `tb_bank_transfer.attempt`, `tb_bank_transfer.lockKey`, `tb_bank_transfer.referenceId`, `tb_bank_transfer.idempotencyKey`, `tb_bank_transfer.amount`, `tb_bank_transfer.bankBin`, `tb_bank_transfer.accountNumber`, `tb_bank_transfer.accountHolder`, `tb_bank_transfer.status`, `tb_bank_transfer.sendCount`, `tb_bank_transfer.sentAt`, `tb_bank_transfer.channel`, `tb_bank_transfer.gatewayId`, `tb_bank_transfer.bankReference`, `tb_bank_transfer.recipientName`, `tb_bank_transfer.resolvedBy`, `tb_bank_transfer.resolveNote`, `tb_bank_transfer.errorMessage`, `tb_bank_transfer.approvedBy`, `tb_bank_transfer.lastCheckedAt`, `tb_bank_transfer.alertedAt`, `tb_bank_transfer.completedAt`; đăng ký trong `src/data-source.ts`
- [ ] T005 [P] Thêm `data-model.md` `tb_refund_request.bankBin`, `tb_refund_request.transferReference`, `tb_refund_request.manualBy` và `tb_refund_request.needsReview` vào `src/entities/refund_request.entity.ts`
- [ ] T006 Tạo `src/migrations/1798156800000-bank-transfer.ts` theo `data-model.md` mục Migration; kiểm tra up, down, up và việc `down` từ chối khi còn lệnh đang chạy, trên schema tạm
- [ ] T007 Viết `src/utils/vietqr-bank.util.spec.ts` chốt từng mã theo danh sách chính thức, rồi sửa 5 mã sai và tách tập nhận được chuyển khoản trong `src/utils/vietqr-bank.util.ts` theo R12; thêm hàm suy mã từ tên theo R10; dùng tập mới trong `SetBankAccountDto` của `src/dtos/payout.dto.ts`
- [ ] T008 Tạo `src/common/interfaces/payout-gateway.interface.ts` theo R1
- [ ] T009 Viết `src/services/payos-payout.service.spec.ts` rồi `src/services/payos-payout.service.ts`: thiếu khóa, ánh xạ trạng thái R6, phân loại lỗi R4, lọc đúng `referenceId`, HTTP 200 có `code` khác `00`, thiếu từng khóa một, nhiều giao dịch, số dư dạng chuỗi, tắt log SDK, không tự thử lại, không lộ khóa hay số tài khoản trong lỗi (R14); đăng ký và xuất `PAYOUT_GATEWAY` trong `src/modules/payOS.module.ts`
- [ ] T031 Đặt `PAYOS_PAYOUT_*` rỗng trong mọi live test khởi động `AppModule`: `test/backend-review-live-db.e2e-spec.ts` và `test/uc05` đến `test/uc11` (bản `*-live-db.e2e-spec.ts`), để bộ lịch không bao giờ dùng khóa thật (chặn T013)
- [ ] T035 [P] Viết `scripts/check-payout-lookup.ts` chỉ đọc theo `quickstart.md`, dùng `PayosPayoutService.findByReference`

**Checkpoint**: Migration chạy hai chiều, build đạt, máy chủ khởi động khi thiếu khóa kênh chi.

## Phase 3: User Story 1 - Duyệt một yêu cầu (P1) 🎯 MVP

**Independent Test**: Kịch bản 1 và 2 trong [quickstart.md](quickstart.md).

- [ ] T010 [US1] Tạo `test/uc12-bank-transfer-live-db.e2e-spec.ts` với schema tạm, cổng chi giả, `PAYOS_PAYOUT_*` rỗng; viết ca duyệt thành công, thất bại, bị hoàn lại, 20 người cùng duyệt, sai trạng thái, sai quyền
- [ ] T011 [US1] Tách phần hoàn tất trong `src/services/admin/admin-moderation.service.ts` thành hàm dùng chung cho chuyển tay và tự động; thêm hàm chuyển sang `FAILED`; giữ các ca cũ trong `src/services/admin/admin-moderation.service.spec.ts` đạt
- [ ] T012 [US1] Viết `src/services/bank-transfer.service.ts`: duyệt một hoàn cọc, chốt bản sao, `fingerprint` (R8), `lockKey` (R3), mã và nội dung (R13), gửi sau commit, áp trạng thái, đối chiếu bản chốt (R6), kết thúc theo thứ tự khóa R7, cảnh báo Quản trị viên khi lỗi hoặc khác tên người nhận; đăng ký service và import `PayOSModule` trong `src/modules/admin.module.ts`
- [ ] T013 [US1] Tạo `src/services/bank-transfer.scheduler.ts` theo R5 và đăng ký trong `src/modules/admin.module.ts`
- [ ] T014 [US1] Tạo `src/dtos/transfer.dto.ts` và `src/controllers/admin/admin-transfer.controller.ts`: số dư, duyệt một hoàn cọc (gồm quy tắc và lưu `bankBin`), lịch sử lệnh chi theo `contracts/auto-transfer-api.md`; `HttpCode(200)`, Swagger; đăng ký trong `src/modules/admin.module.ts` **trước** `AdminPayoutController`
- [ ] T015 [US1] Cập nhật `getRefunds` trong `src/services/admin/admin-moderation.service.ts` và bộ lọc trong `src/dtos/admin/moderation.dto.ts` với trạng thái mới, `bankBin`, `fingerprint`, `manualBy`, `transferReference`, `transferError`
- [ ] T016 [US1] Che `FAILED`, `MANUAL` thành `PROCESSING` cho khách trong `src/services/booking.service.ts`, kèm ca trong `src/services/booking.service.spec.ts`; đếm mọi trạng thái chưa xong trong `src/services/report.service.ts`, kèm ca trong `src/services/report.service.spec.ts` xác nhận doanh thu chỉ trừ khi `COMPLETED`

**Checkpoint**: Duyệt từng khoản dùng được trọn vẹn.

## Phase 4: User Story 3 - Không chuyển hai lần (P1)

**Independent Test**: Kịch bản 3, 4 và 9 trong [quickstart.md](quickstart.md).

- [ ] T017 [US3] Viết `src/services/bank-transfer.service.spec.ts` cho mọi nhánh R4: mất phản hồi sau khi nhận, mất trước khi nhận, từ chối rõ ràng ở lần đầu, **trùng khóa ở lần gửi lại khi tra không thấy**, HTTP 200 có mã lỗi, `401`, `429`, tra lỗi, nhiều kết quả, gửi lại cùng khóa, tối đa 5 lần, quá 24 giờ, lệch bản chốt, cảnh báo đúng một lần mỗi loại và không gửi lại sau cảnh báo, khác tên người nhận, mọi ô trong bảng kết luận tay R16, tra lại mã cũ trước lần chuyển mới, hủy lệnh chưa gửi, mã lỗi lạ, đổi kênh chi khi lệnh ở `SENDING` và ở `SENT` (R17)
- [ ] T018 [US3] Viết ca trong `test/uc12-bank-transfer-live-db.e2e-spec.ts`: dừng sau `SENDING` rồi chạy lại, hai bộ gửi cùng gửi mới và cùng gửi lại, cơ sở dữ liệu từ chối `lockKey` trùng, thao tác tay bị chặn khi đang chuyển
- [ ] T019 [US3] Hoàn thiện phục hồi, cảnh báo, kết luận tay và hủy lệnh chưa gửi trong `src/services/bank-transfer.service.ts` theo R4, R5, R16; thêm `POST /admin/transfers/:id/resolve` và `POST /admin/transfers/:id/cancel` vào `src/controllers/admin/admin-transfer.controller.ts`

## Phase 5: User Story 2 - Duyệt toàn bộ (P1)

**Independent Test**: Kịch bản 5 và 6 trong [quickstart.md](quickstart.md).

- [ ] T020 [US2] Viết ca trong `test/uc12-bank-transfer-live-db.e2e-spec.ts`: xem trước, khoản bị bỏ qua, khoản mới chen vào, tổng đổi, tài khoản nhận đổi, thiếu số dư, không đọc được số dư, một khoản lỗi không ảnh hưởng khoản khác, hai người cùng duyệt toàn bộ
- [ ] T021 [US2] Thêm xem trước và duyệt toàn bộ hoàn cọc vào `src/services/bank-transfer.service.ts` theo R8, R9 và `src/controllers/admin/admin-transfer.controller.ts`

## Phase 6: User Story 6 - Chi cho Chủ cơ sở (P1)

**Independent Test**: Kịch bản 8 và 9 trong [quickstart.md](quickstart.md).

- [ ] T022 [US6] Viết ca trong `test/uc12-bank-transfer-live-db.e2e-spec.ts`: duyệt một, duyệt toàn bộ, chưa có tài khoản, đổi tài khoản giữa chừng, lỗi rồi duyệt lại, khoản từng lỗi được trả về không lọt vào duyệt toàn bộ, đang chuyển tay thì từ chối, gọi `approval-preview` qua HTTP không bị `:id` nuốt
- [ ] T023 [US6] Sửa `src/services/payout.service.ts`: chốt tài khoản và kết thúc dùng chung, trạng thái `FAILED`, chặn `claim`, `confirm`, `release` khi có `lockKey`, bỏ cảnh báo "trả về hàng chờ" cho lệnh tự động, che `FAILED` với Chủ cơ sở cả khi hiển thị lẫn khi lọc; cập nhật `src/dtos/payout.dto.ts`; giữ `test/uc11-payout-live-db.e2e-spec.ts` đạt
- [ ] T024 [US6] Nối `OWNER_PAYOUT` vào `src/services/bank-transfer.service.ts` và bốn endpoint trong `src/controllers/admin/admin-transfer.controller.ts`; đếm `FAILED` vào khoản chờ chi trong `src/services/report.service.ts`

## Phase 7: User Story 4 - Xử lý yêu cầu lỗi (P2)

**Independent Test**: Kịch bản 7 trong [quickstart.md](quickstart.md).

- [ ] T025 [US4] Viết ca trong `test/uc12-bank-transfer-live-db.e2e-spec.ts` và `src/services/admin/admin-moderation.service.spec.ts`; sửa ca hoàn tất trong `test/uc10-live-db.e2e-spec.ts` sang giữ rồi ghi mã giao dịch; các ca: duyệt lại, giữ để chuyển tay rồi duyệt toàn bộ không trả lần nữa, trả lại, thiếu và đủ mã giao dịch, từ chối, yêu cầu cập nhật hai vòng đều có thông báo, rút lại yêu cầu và trả lại chuyển tay của khoản từng lỗi không lọt vào duyệt toàn bộ, khách sửa, người khác sửa, sửa sai trạng thái
- [ ] T026 [US4] Sửa `updateRefundStatus`, thêm giữ và trả chuyển tay, yêu cầu và rút yêu cầu cập nhật tài khoản trong `src/services/admin/admin-moderation.service.ts`, `src/dtos/admin/moderation.dto.ts`, `src/controllers/admin/admin-moderation.controller.ts`
- [ ] T027 [US4] Thêm `PUT /transactions/refund-account` vào `src/controllers/bookingProcess.controller.ts` và `src/services/bookingProcess.service.ts`, giới hạn tần suất, email và thông báo theo contract; thêm `refundBankUpdateReason` vào `src/services/booking.service.ts` và `src/dtos/booking.dto.ts`

## Phase 8: User Story 5 - Chọn ngân hàng từ danh sách (P2)

**Independent Test**: Hủy đơn với mã đúng, mã lạ, chỉ có tên, tên không khớp.

- [ ] T028 [P] [US5] Tạo `src/controllers/bank.controller.ts` (`GET /banks`, công khai), đăng ký trong `src/modules/payment.module.ts`
- [ ] T029 [US5] Viết ca trong `src/services/booking.service.spec.ts` và `src/services/bookingProcess.service.spec.ts` cho bốn trường hợp trên và số tài khoản sai mẫu
- [ ] T030 [US5] Sửa `CancelBookingRequestDto` trong `src/dtos/booking.dto.ts`, `validateBankDetails` trong `src/services/booking.service.ts` và chỗ tạo yêu cầu trong `src/services/bookingProcess.service.ts` theo R10

## Phase 9: Polish

- [ ] T032 Kiểm tra log và thông báo trong `test/uc12-bank-transfer-live-db.e2e-spec.ts` không chứa khóa hoặc số tài khoản đầy đủ (FR-018), và đối soát tổng tiền theo SC-005
- [ ] T033 Chạy toàn bộ quickstart tự động: build, lint, unit, mocked E2E, live E2E của mọi UC; dọn schema tạm
- [ ] T034 Cập nhật `docs/usecase-audit.md` và `docs/task.md`, gồm việc cho `cms-datn`, `fe-datn`, `mobile-app` và lưu ý phát hành CMS cùng đợt (R11)

## Dependencies & Execution Order

- T001 → T004. T009 → T035. T031 → T013. Phase 2 chặn mọi story.
- US1 → US3 → US2 → US6 → US4. US5 chỉ cần Phase 2.
- Không điền khóa kênh chi thật trước khi T033 đạt và các bước phát hành trong `quickstart.md` đã làm.
- Trong mỗi story: test trước, code sau.
- Mọi endpoint `POST` mới ở T019, T021, T024, T026 trả `200` và có Swagger; T027, T028 cũng có Swagger.

## Parallel Opportunities

- T002 cùng T003; T005 cùng T008; T028 cùng bất kỳ task nào sau Phase 2.
- Các story còn lại chạm chung `bank-transfer.service.ts` nên làm tuần tự.

## Implementation Strategy

MVP là US1 và US3: duyệt từng khoản an toàn. Sau đó thêm duyệt toàn bộ, Chủ cơ sở, xử lý lỗi và danh sách ngân hàng. Không dùng tiền thật cho tới khi T033 đạt; lần chạy tiền thật do người dùng làm theo quickstart.
