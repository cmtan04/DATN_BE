# Implementation Plan: Khớp nghiệp vụ với SRS và chi trả phí hủy cho Chủ cơ sở

**Branch**: `011-srs-alignment` | **Date**: 2026-12-22 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/011-srs-alignment/spec.md`

## Summary

Sửa 5 chỗ lệch SRS và thêm luồng chi trả nửa phí hủy cho Chủ cơ sở. Điểm khó nhất là khoản chi trả: tiền chuyển ngoài hệ thống, nên hệ thống chốt bản sao tài khoản và khóa quyền xử lý **trước** khi Quản trị viên chuyển. Chi tiết quyết định ở [research.md](research.md).

## Technical Context

**Language/Version**: TypeScript 5.7, Node.js

**Primary Dependencies**: NestJS 11, TypeORM 0.3, `typeorm-transactional`, `@nestjs/event-emitter`, `@nestjs/throttler`, bcrypt, nodemailer. Không thêm dependency.

**Storage**: MySQL 8.0 InnoDB; 2 bảng mới, 1 cột mới ([data-model.md](data-model.md))

**Testing**: Jest 30, Supertest; live E2E trên MySQL local với schema tạm

**Target Platform**: Backend một instance

**Project Type**: web-service

**Performance Goals**: Báo cáo một năm của một Chủ cơ sở trả về dưới 1 giây trên dữ liệu đồ án

**Constraints**: Không gọi SMTP/FCM trong giao dịch cơ sở dữ liệu; ngày tính theo giờ Việt Nam (UTC+7); giữ nguyên tên trường API đang có

**Scale/Scope**: 7 user story, 33 yêu cầu, chỉ `be-datn`

## Constitution Check

| Nguyên tắc | Kết quả |
|---|---|
| I. Phân tầng, side effect qua EventEmitter2 | Đạt, trừ `PayoutService` không có repository riêng; xem Complexity Tracking. Email đi qua sự kiện sau commit |
| II. Toàn vẹn giao dịch | Đạt. Khoản chi trả tạo trong giao dịch hủy; bắt đầu chuyển khóa dòng |
| III. Bảo mật | Đạt. Role + audience `cms`, xác nhận mật khẩu, che số tài khoản |
| IV. Schema | **Cần sửa hiến pháp**: thiết kế ghi 21 bảng, tính năng này thành 23. Xem Complexity Tracking |
| V. Đơn giản, có test | Đạt. Dùng lại phép quét đỉnh của kiểm tra phòng trống, `NotificationWriter`, `CredentialThrottle`, bảng mã VietQR |

Kiểm tra lại sau thiết kế: ngoài hai điểm nêu ở mục I và IV, không có vi phạm khác. Việc sửa hiến pháp lên 1.1.0 là task T001, phải xong trước T003 và cần người dùng duyệt ở Gate 2.

## Project Structure

### Documentation (this feature)

```text
specs/011-srs-alignment/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/srs-alignment-api.md
├── checklists/
└── tasks.md
```

### Source Code (repository root)

```text
src/
├── assets/enum/{notification,payment}.enum.ts        # loại thông báo, PayoutStatus
├── entities/{owner_bank_account,owner_payout}.entity.ts   # mới
├── entities/booking.entity.ts                         # cancelledAt
├── data-source.ts                                     # đăng ký entity
├── migrations/1797984000000-srs-alignment-owner-payout.ts # mới
├── controllers/owner/owner-payout.controller.ts       # mới
├── controllers/admin/admin-payout.controller.ts       # mới
├── dtos/payout.dto.ts                                 # mới
├── dtos/{booking,report}.dto.ts
├── dtos/admin/moderation.dto.ts
├── dtos/location/{updateLocation,getLocations}.dto.ts
├── services/payout.service.ts                         # mới
├── services/transaction-email.service.ts              # mới, email theo sự kiện
├── services/{booking,bookingProcess,report,notification-push}.service.ts
├── services/admin/admin-moderation.service.ts
├── services/owner/location.service.ts                 # READ COMMITTED
├── repositories/{booking,location}.repository.ts
├── utils/{date,refund}.util.ts
└── modules/{owner,admin,bookingProcess,booking,notification-data}.module.ts
test/
├── uc05|07|08|10-live-db.e2e-spec.ts                  # mở rộng
└── uc11-payout-live-db.e2e-spec.ts                    # mới
```

**Structure Decision**: Giữ cấu trúc hiện tại. `PayoutService` dùng chung cho hai controller; không tạo repository riêng vì chỉ có một nơi dùng.

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| Bảng thứ 22: `tb_owner_payout` | Mỗi khoản cần trạng thái, người xử lý, bản sao tài khoản và mã giao dịch riêng | Thêm cột vào `tb_refund_request` không được: hủy dưới 24 giờ không tạo yêu cầu hoàn tiền nhưng vẫn phải trả Chủ cơ sở |
| `PayoutService` gọi TypeORM trực tiếp, không qua repository riêng (nguyên tắc I) | Mọi thao tác là khóa dòng và đổi trạng thái trong một giao dịch, chỉ một nơi dùng | Một lớp repository chỉ chuyển tiếp lời gọi. `ReportService` và `AdminModerationService` đang làm như vậy |
| Bảng thứ 23: `tb_owner_bank_account` | Cần một dòng riêng để khóa khi vừa đổi vừa chốt | Đưa vào `tb_user_profile` làm số tài khoản lọt vào mọi truy vấn hồ sơ; `tb_owner_application` có nhiều dòng mỗi người |
