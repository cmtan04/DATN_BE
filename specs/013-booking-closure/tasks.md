# Tasks: Đóng đơn đúng cách khi lỗi không do khách, khách không đến hoặc quên trả phòng

**Input**: Design documents from `/specs/013-booking-closure/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/booking-closure-api.md](contracts/booking-closure-api.md)

**Tests**: Bắt buộc theo hiến pháp mục V và quy tắc DATN. Viết test trước, thấy thất bại, rồi mới viết code. Giữ và commit test.

## Phase 1: Setup

- [X] T001 PR #6 và #7 đã hợp nhất; nhánh `013-booking-closure` đã rebase lên `origin/develop` (`2c66f1b`). Rebase lại trước mỗi lần push

## Phase 2: Foundational

- [X] T002 Thêm `NO_SHOW` và `NoShowState` vào `src/assets/enum/payment.enum.ts`; thêm `BOOKING_NO_SHOW`, `NO_SHOW_DISPUTED`, `NO_SHOW_DECIDED` vào `src/assets/enum/notification.enum.ts` và danh sách đẩy trong `src/services/notification-push.service.ts`; thêm khóa `no_show` vào `STATUS_NAMES` của `src/services/report.service.ts` để build đạt
- [X] T003 Thêm vào `src/entities/booking.entity.ts` các cột theo `data-model.md`: `tb_booking.cancelledBy`, `tb_booking.cancelReason`, `tb_booking.noShowState`, `tb_booking.noShowAt`, `tb_booking.noShowBy`, `tb_booking.arrivalNote`, `tb_booking.noShowDecidedBy`, `tb_booking.noShowDecisionNote`
- [X] T004 Tạo `src/migrations/1798329600000-booking-closure.ts` theo `data-model.md` mục Migration; kiểm tra up, down, up và `down` từ chối khi còn đơn `NO_SHOW`, trên schema tạm
- [X] T005 Tạo `test/uc13-booking-closure-live-db.e2e-spec.ts` với schema tạm, `PAYOS_PAYOUT_*` rỗng và hàm tạo đơn ở từng trạng thái, dùng lại `test/live-db-helper.cjs`

**Checkpoint**: Migration chạy hai chiều, build đạt.

## Phase 3: User Story 1 - Quản trị viên hủy, hoàn 100% (P1) 🎯 MVP

**Independent Test**: Kịch bản 1, 2, 3 trong [quickstart.md](quickstart.md).

- [X] T006 [US1] Viết ca unit trong `src/services/bookingProcess.service.spec.ts` và ca live: hoàn 100% dưới 24 giờ, không có khoản chi, đơn chưa trả, trạng thái bị từ chối, thiếu lý do, sai quyền, 20 thao tác đồng thời, tài khoản rỗng không duyệt chuyển được, hủy đơn đã nhận phòng, khách không hủy được đơn `NO_SHOW` ở cả ba bước, lý do 501 ký tự, nội dung thông báo có lý do, payOS lỗi vẫn trả 200, phòng được trả về lịch trống và liên kết thanh toán được đóng
- [X] T007 [US1] Sửa `src/services/bookingProcess.service.ts` theo R6: `cancelLocked` nhận người hủy và tập trạng thái riêng; thêm `cancelByAdmin`; lưu `data-model.md` `tb_booking.cancelledBy`, `tb_booking.cancelReason` cho cả hai đường hủy; thông báo, email và thông báo đẩy có lý do
- [X] T008 [US1] Tạo `src/dtos/booking-closure.dto.ts`, `src/services/admin/admin-booking.service.ts` và `src/controllers/admin/admin-booking.controller.ts`: tìm đơn kèm `disputedCount` (FR-021) và hủy, có ca live cho bộ lọc, `disputedCount`, `reportedNoShowCount` và `finishedCount`; đăng ký trong `src/modules/admin.module.ts`, import `BookingProcessModule`
- [X] T009 [US1] Trả `cancelledByAdmin`, `cancelReason` trong `src/repositories/booking.repository.ts`, `src/services/booking.service.ts`, `src/services/owner/owner-booking.service.ts` và DTO tương ứng, kèm ca test
- [X] T026 [US1] Sửa `src/services/admin/admin-moderation.service.ts` theo R6: khoản hoàn chưa có tài khoản và không cho từ chối; ca trong `src/services/admin/admin-moderation.service.spec.ts` và live

**Checkpoint**: Quản trị viên hủy và hoàn 100% dùng được trọn vẹn.

## Phase 4: User Story 2 - Khóa địa điểm (P1)

**Independent Test**: Kịch bản 4 trong [quickstart.md](quickstart.md).

- [X] T010 [US2] Viết ca live: xem trước, giữ đơn, hủy hết, đơn đang lưu trú không đổi, một đơn lỗi không chặn đơn khác, đơn đã qua giờ trả phòng không bị hủy theo, body cũ không có `cancelBookings`
- [X] T011 [US2] Thêm `upcoming-bookings` vào `src/controllers/admin/admin-booking.controller.ts`; thêm `cancelBookings` vào `src/dtos/admin/moderation.dto.ts`; `src/controllers/admin/admin-moderation.controller.ts` gọi một hàm của `src/services/admin/admin-booking.service.ts`, hàm này khóa rồi hủy theo R7

**Checkpoint**: Khóa địa điểm không bỏ rơi khách.

## Phase 5: User Story 3 - Khách không đến (P1)

**Independent Test**: Kịch bản 5, 6, 7, 9, 10 trong [quickstart.md](quickstart.md).

- [X] T012 [US3] Viết `src/services/booking-closure.service.spec.ts` và ca live cho mọi dòng `NO_SHOW` trong bảng chuyển trạng thái của `data-model.md`, gồm hạn báo, hạn phản hồi, sai chủ, hai bộ lịch cùng chạy, một đơn lỗi, quá 200 đơn, đơn cũ không có khoản chi
- [X] T013 [US3] Tạo `src/services/booking-closure.service.ts`: báo không đến, phản hồi, kết luận, chốt; ghi `data-model.md` `tb_booking.noShowState`, `tb_booking.noShowAt`, `tb_booking.noShowBy`, `tb_booking.arrivalNote`, `tb_booking.noShowDecidedBy`, `tb_booking.noShowDecisionNote`; dùng `createOwnerPayout` của `src/services/bookingProcess.service.ts` với nội dung thông báo theo nguồn; đăng ký trong `src/modules/bookingProcess.module.ts`
- [X] T014 [US3] Thêm `closeDueBookings` vào `src/services/booking-expiration.scheduler.ts` bằng `@Cron` riêng, gồm hai nhóm `CONFIRMED` và `NO_SHOW` của R5, kèm ca trong `src/services/booking-expiration.scheduler.spec.ts`
- [X] T015 [US3] Thêm ba endpoint theo contract: `src/controllers/owner/owner-booking.controller.ts` (import `BookingProcessModule` trong `src/modules/owner.module.ts`), `src/controllers/booking-closure.controller.ts` mới trong `src/modules/bookingProcess.module.ts` (xuất `BookingClosureService`), `src/controllers/admin/admin-booking.controller.ts`
- [X] T016 [US3] Chặn khách hủy sau giờ trả phòng trong `src/services/booking.service.ts` và `src/services/bookingProcess.service.ts` (FR-011), kèm ca unit và live
- [X] T017 [US3] Thêm `source`, `guestReplied`, `ownerReportedNoShowCount`, `ownerFinishedCount` (có ca test số đếm gồm báo cáo bị bác); sửa thông báo đã chi trong `src/services/payout.service.ts` và nội dung chuyển khoản trong `src/services/bank-transfer.service.ts` theo nguồn khoản chi vào `src/services/payout.service.ts`; bỏ qua khoản `NO_SHOW` với lý do `NO_SHOW_REVIEW` khi xem trước và khi duyệt toàn bộ trong `src/services/bank-transfer.service.ts` và `src/dtos/transfer.dto.ts`; ca live duyệt riêng vẫn được
- [X] T018 [US3] Trả `noShowState`, `guestDeadline`, `canClaimArrival`, `canReportNoShow` và số đếm `no_show`/`noShowCount` trong `src/repositories/booking.repository.ts`, `src/services/booking.service.ts`, `src/services/owner/owner-booking.service.ts`; không trả `arrivalNote` cho Chủ cơ sở; nới bộ lọc trạng thái lên 6 trong `src/dtos/owner/owner-booking.dto.ts` và DTO của khách; `assertNotProcessed` trả 409 cho `NO_SHOW`

**Checkpoint**: Không có khoản chi nào được tạo trước khi khách có đủ 24 giờ.

## Phase 6: User Story 4 - Tự hoàn tất (P2)

**Independent Test**: Kịch bản 8 trong [quickstart.md](quickstart.md).

- [X] T019 [US4] Viết ca unit và live: tự hoàn tất sau 24 giờ, chưa đủ 24 giờ thì không, Chủ cơ sở trả phòng cùng lúc, đánh giá được, doanh thu vào ngày trả phòng đã đặt
- [X] T020 [US4] Thêm nhóm `CHECKED_IN` vào `closeDueBookings` của `src/services/booking-closure.service.ts`, dùng chung thông báo hoàn tất với `completeBooking` trong `src/services/booking.service.ts`

## Phase 7: Polish & Cross-Cutting

- [X] T021 Thêm `NO_SHOW` vào phòng đã bán và bảng trạng thái trong `src/services/report.service.ts`, kèm ca trong `src/services/report.service.spec.ts` và phép so SC-003 trong live test
- [X] T022 [P] Kiểm tra mọi nơi dùng `BookingStatus` trong `src/` và ghi kết luận từng nơi vào `research.md`
- [X] T023 Chạy unit, mocked E2E, live E2E, `build`, `lint`, `tsc`; dọn schema tạm
- [X] T024 [P] Cập nhật Swagger, `README.md`, `docs/usecase-audit.md`, `docs/task.md`; ghi việc còn lại cho CMS, web, mobile
- [X] T025 Soát độc lập bằng subagent mới theo `spec.md`, hiến pháp và diff; sửa blocker

## Dependencies & Execution Order

- Phase 2 chặn mọi story. US1 trước US2 và US3, vì cả hai dùng `cancelByAdmin`. US4 cần T014.
- Mỗi story một commit; không push khi chưa được đồng ý.

## Parallel Example

- T022 và T024 chạy song song. Các story sửa chung `bookingProcess.service.ts` và `booking.repository.ts` nên làm tuần tự.

## Implementation Strategy

US1 là bản dùng được đầu tiên. Commit sau mỗi story, không push khi chưa được đồng ý.
