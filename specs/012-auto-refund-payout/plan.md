# Implementation Plan: Hoàn cọc và chi trả tự động sau khi Quản trị viên duyệt

**Branch**: `012-auto-refund-payout` | **Date**: 2026-12-22 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/012-auto-refund-payout/spec.md`

## Summary

Quản trị viên duyệt từng khoản hoặc toàn bộ; hệ thống ghi lệnh chi vào cơ sở dữ liệu rồi mới gửi sang payOS, tự tra kết quả mỗi phút và cập nhật yêu cầu. Điểm khó nhất là mất phản hồi khi tiền có thể đã đi: hệ thống luôn tra theo mã tham chiếu trước, và cơ sở dữ liệu chặn lệnh thứ hai. Chi tiết ở [research.md](research.md).

## Technical Context

**Language/Version**: TypeScript 5.7, Node.js

**Primary Dependencies**: NestJS 11, TypeORM 0.3, `typeorm-transactional`, `@nestjs/schedule`, `@payos/node` 2.0.5 (đã có API lệnh chi). Không thêm dependency.

**Storage**: MySQL 8.0 InnoDB; 1 bảng mới, 4 cột mới ([data-model.md](data-model.md))

**Testing**: Jest 30, Supertest; live E2E trên MySQL local với schema tạm và cổng chi giả lập

**Target Platform**: Backend một instance

**Project Type**: web-service

**Performance Goals**: Kết quả cuối được cập nhật trong 2 phút (SC-003); duyệt tối đa 200 khoản mỗi lần

**Constraints**: Không gọi payOS trong giao dịch cơ sở dữ liệu; mỗi lần gọi tối đa 10 giây; không ghi khóa và số tài khoản đầy đủ ra log

**Scale/Scope**: 6 user story, 27 yêu cầu, chỉ `be-datn`; CMS, web, mobile làm tiếp theo thứ tự

## Constitution Check

| Nguyên tắc | Kết quả |
|---|---|
| I. Phân tầng, cổng thanh toán qua interface | Đạt với `IPayoutGateway`. `BankTransferService` dùng TypeORM trực tiếp; xem Complexity Tracking |
| II. Toàn vẹn giao dịch | Đạt. Ghi trước, gửi sau commit; khóa dòng theo thứ tự cố định; mỗi lệnh một giao dịch |
| III. Bảo mật | Đạt. Role + audience `cms`; Quản trị viên không đổi được nơi nhận; che số tài khoản |
| IV. Schema | **Cần sửa hiến pháp** lên 1.2.0: 23 thành 24 bảng, thêm `tb_bank_transfer`; mục Integrations thêm kênh chi payOS, mục I ghi `IPayoutGateway` và cho phép service chỉ có khóa dòng và đổi trạng thái dùng TypeORM trực tiếp |
| V. Đơn giản, có test | Đạt. Dùng lại `NotificationWriter`, `TransactionEmailService`, bảng mã ngân hàng, bộ lịch có sẵn |

Kiểm tra lại sau thiết kế: không có vi phạm khác. Sửa hiến pháp là T001, cần người dùng duyệt ở Gate 2.

## Project Structure

### Documentation (this feature)

```text
specs/012-auto-refund-payout/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/auto-transfer-api.md
├── checklists/{requirements,money-transfer}.md
└── tasks.md
```

### Source Code (repository root)

```text
src/
├── assets/enum/{payment,notification}.enum.ts
├── common/interfaces/payout-gateway.interface.ts      # mới
├── entities/bank_transfer.entity.ts                   # mới
├── entities/refund_request.entity.ts                  # bankBin, transferReference, manualBy, needsReview
├── data-source.ts
├── migrations/1798156800000-bank-transfer.ts          # mới
├── services/payos-payout.service.ts                   # mới, gọi payOS
├── services/bank-transfer.service.ts                  # mới, duyệt, gửi, tra, kết thúc
├── services/bank-transfer.scheduler.ts                # mới
├── services/{payout,booking,bookingProcess,report,notification-push}.service.ts
├── services/admin/admin-moderation.service.ts
├── repositories/booking.repository.ts
├── controllers/admin/admin-transfer.controller.ts     # mới; đăng ký TRƯỚC AdminPayoutController
├── controllers/bank.controller.ts                     # mới, GET /banks
├── controllers/bookingProcess.controller.ts           # PUT refund-account
├── dtos/{transfer,payout,booking}.dto.ts
├── dtos/admin/moderation.dto.ts
├── utils/vietqr-bank.util.ts                          # sửa 5 mã sai, suy mã từ tên
└── modules/{payOS,admin,payment}.module.ts
scripts/check-payout-lookup.ts                         # mới, chỉ đọc
test/uc12-bank-transfer-live-db.e2e-spec.ts            # mới
README.md                                              # ba biến môi trường mới
```

**Structure Decision**: Giữ cấu trúc hiện tại. Một `BankTransferService` cho cả hai loại; phần khác nhau (điều kiện và cách kết thúc) nằm ở `AdminModerationService` và `PayoutService`, được `BankTransferService` gọi. Hai service đó chỉ đọc bảng lệnh chi để chặn, nên không có phụ thuộc vòng.

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| Bảng thứ 24: `tb_bank_transfer` | Phải có dấu vết bền vững trước khi gọi mạng, khóa chống trùng và lịch sử từng lần | Thêm cột vào hai bảng nguồn sẽ lặp khoảng 10 cột và mất lịch sử lần trước |
| `BankTransferService` không có repository riêng (nguyên tắc I) | Mọi thao tác là khóa dòng và đổi trạng thái, chỉ một nơi dùng | Giống `PayoutService`; lớp repository chỉ chuyển tiếp lời gọi |
