# Implementation Plan: Đóng đơn đúng cách khi lỗi không do khách, khách không đến hoặc quên trả phòng

**Branch**: `013-booking-closure` | **Date**: 2026-12-22 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/013-booking-closure/spec.md`

## Summary

Thêm quyền hủy của Quản trị viên (hoàn 100%), trạng thái đơn `NO_SHOW` với ba bước chờ khách phản hồi, tranh chấp, đã chốt, và bộ lịch tự đóng đơn quá hạn. Khoản chi chỉ được tạo khi đơn đã chốt, nên không bao giờ phải thu hồi khoản chi. Hoàn tiền và chi tiền dùng nguyên luồng duyệt của 012. Chi tiết ở [research.md](research.md).

## Technical Context

**Language/Version**: TypeScript 5.7, Node.js

**Primary Dependencies**: NestJS 11, TypeORM 0.3, `typeorm-transactional`, `@nestjs/schedule`. Không thêm dependency.

**Storage**: MySQL 8.0 InnoDB (môi trường thật là TiDB); 0 bảng mới, 8 cột mới trên `tb_booking` ([data-model.md](data-model.md))

**Testing**: Jest 30, Supertest; live E2E trên MySQL local với schema tạm

**Target Platform**: Backend một instance; khóa dòng vẫn bảo đảm đúng khi có nhiều instance

**Project Type**: web-service

**Performance Goals**: Đơn quá hạn được đóng trong 25 giờ sau giờ trả phòng (SC-002); đọc theo trang 200 đơn

**Constraints**: Không gọi payOS trong giao dịch cơ sở dữ liệu; mỗi đơn một giao dịch; không sửa `package.json`, `.env`

**Scale/Scope**: 4 user story, 21 yêu cầu, chỉ `be-datn`

## Constitution Check

| Nguyên tắc | Kết quả |
|---|---|
| I. Phân tầng | Đạt. `BookingClosureService` dùng TypeORM trực tiếp để khóa dòng và đổi trạng thái, đúng ngoại lệ hiến pháp 1.2.0 đã ghi |
| II. Toàn vẹn giao dịch | Đạt. Khóa đơn trước, đọc lại trạng thái, mỗi đơn một giao dịch; `UNIQUE(bookingId)` của khoản chi chặn chi trùng |
| III. Bảo mật | Đạt. Role và audience `cms` cho Quản trị viên và Chủ cơ sở; kiểm tra sở hữu cho Chủ cơ sở và Khách hàng; Quản trị viên không nhập được tài khoản của khách |
| IV. Schema | Đạt. Vẫn 24 bảng; một migration có `up` và `down` |
| V. Đơn giản, có test | Đạt. Dùng lại `cancelLocked`, `createOwnerPayout`, `NotificationWriter`, `TransactionEmailService`, bộ lịch hiện có |

Kiểm tra lại sau thiết kế: không có vi phạm.

## Project Structure

### Documentation (this feature)

```text
specs/013-booking-closure/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/booking-closure-api.md
├── checklists/{requirements,booking-closure}.md
└── tasks.md
```

### Source Code (repository root)

```text
src/
├── assets/enum/{payment,notification}.enum.ts              # NO_SHOW, NoShowState, loại thông báo
├── entities/booking.entity.ts                              # 8 cột
├── migrations/1798329600000-booking-closure.ts             # mới
├── utils/date.util.ts                                      # dùng lại getCheckInWindow
├── services/booking-closure.service.ts                     # mới: báo, phản hồi, phân xử, tự đóng
├── services/booking-expiration.scheduler.ts                # gọi thêm một việc
├── services/bookingProcess.service.ts                      # cancelByAdmin, createOwnerPayout công khai, chặn hủy trễ
├── services/admin/admin-moderation.service.ts              # khoản hoàn chưa có tài khoản, không từ chối
├── services/admin/admin-booking.service.ts                 # mới: tìm đơn, khóa địa điểm và hủy hàng loạt
├── services/{payout,bank-transfer,report,booking,notification-push}.service.ts
├── services/owner/owner-booking.service.ts
├── repositories/booking.repository.ts
├── controllers/admin/admin-booking.controller.ts           # mới
├── controllers/admin/admin-moderation.controller.ts        # khóa địa điểm có lựa chọn
├── controllers/booking-closure.controller.ts               # mới: khách báo đã đến
├── controllers/owner/owner-booking.controller.ts
├── dtos/{booking-closure,booking,transfer}.dto.ts, dtos/owner/owner-booking.dto.ts, dtos/admin/moderation.dto.ts
└── modules/{bookingProcess,admin,owner}.module.ts
test/uc13-booking-closure-live-db.e2e-spec.ts               # mới
```

**Structure Decision**: `BookingClosureService` nằm cùng module với `BookingProcessService` (`BookingProcessModule`), vì cần `createOwnerPayout` và bộ lịch. `AdminModule` import thêm `BookingProcessModule`, `OwnerModule` cũng vậy; không module nào bị import ngược lại. Endpoint của khách nằm ở controller mới trong `BookingProcessModule`, vì đặt ở `BookingModule` sẽ tạo vòng.

## Complexity Tracking

Không có vi phạm cần giải trình.
