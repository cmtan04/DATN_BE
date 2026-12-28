# Implementation Plan: Tách thông báo quản lý khỏi app và web

**Branch**: `019-notification-audience` | **Date**: 2026-12-24 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/019-notification-audience/spec.md`

## Summary

Thêm cột `audience` vào `tb_notification`. Nơi tạo thông báo bắt buộc ghi phía; danh sách, bộ đếm, luồng trực tiếp và đánh dấu đã đọc lọc theo `aud` của token; đẩy FCM bỏ qua phía quản lý. Migration xếp phía cho dòng cũ. Lý do ở [research.md](research.md).

## Technical Context

**Language/Version**: TypeScript 5.7, Node.js

**Primary Dependencies**: NestJS 11, TypeORM 0.3, `rxjs`, `firebase-admin`. Không thêm dependency.

**Storage**: MySQL 8.0 InnoDB; thêm 1 cột, 1 migration có cập nhật dữ liệu ([data-model.md](data-model.md))

**Testing**: Jest 30, Supertest; live E2E trên MySQL local với schema tạm

**Target Platform**: Backend một instance

**Project Type**: web-service

**Performance Goals**: Không thêm truy vấn; dùng lại chỉ mục theo `userId` đang có

**Constraints**: Contract chỉ thêm trường; không sửa `package.json`, `.env`; không chạy migration trên schema chính khi chưa được duyệt; không gửi FCM thật trong test

**Scale/Scope**: 4 user story, 10 yêu cầu, chỉ `be-datn`

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Nguyên tắc | Kết quả |
|---|---|
| I. Phân tầng | Đạt. Lọc ở repository; tạo vẫn qua `NotificationWriter`; đẩy bằng sự kiện sau commit |
| II. Toàn vẹn giao dịch | Đạt. Không đổi khóa, trạng thái đơn hay tiền |
| III. Bảo mật | Đạt. Phía lấy từ `aud` của token đã xác thực; kiểm tra chủ sở hữu giữ nguyên |
| IV. Schema | Đạt. Migration có `up`, `down`; không thêm bảng; cập nhật Swagger |
| V. Đơn giản, có test | Đạt. Không thêm lớp, bảng hay dependency; test cho lọc theo audience |

Kiểm tra lại sau thiết kế: đạt.

## Blast radius

`CreateNotificationData.audience` là trường bắt buộc nên mọi nơi tạo thông báo phải sửa: 26 hàm gọi `NotificationWriter.stage`, cộng 3 nơi gọi `record` trực tiếp, trong 12 service và 1 util. Trong đó có `BookingProcessService`, `BankTransferService`, `PayoutService` (vùng thanh toán), nhưng chỉ thêm một trường vào dữ liệu thông báo. Vì vượt 15 nơi gọi và chạm vùng thanh toán, cần duyệt rõ ở Gate 2.

## Phát hành

1. Sao lưu, rồi chạy migration trước khi khởi động phiên bản mới. Phiên bản cũ vẫn chạy được với cột mới.
2. Khi quay lui, chạy phiên bản cũ trước rồi mới `down`.

## Project Structure

### Documentation (this feature)

```text
specs/019-notification-audience/
├── spec.md, plan.md, research.md, data-model.md, quickstart.md, tasks.md
├── contracts/notification-audience.md
└── checklists/{requirements,audience-data}.md
```

### Source Code (repository root)

```text
src/
├── entities/notifications.entity.ts                    # 1 cột
├── migrations/1798848000000-notification-audience.ts   # mới
├── dtos/notification.dto.ts                            # 1 trường
├── repositories/notification.repository.ts             # ghi, lọc, đếm
├── services/notification.service.ts                    # lọc, đánh dấu đã đọc
├── controllers/notification.controller.ts              # truyền aud, lọc SSE
├── services/notification-push.service.ts               # bỏ qua phía quản lý
├── services/notification-writer.service.ts             # lịch đơn, hồ sơ mới
├── services/{booking,bookingProcess,booking-closure,bank-transfer,payout}.service.ts
├── services/{location-question,location-review,location-unlock}.service.ts
├── services/admin/{admin-moderation,admin-user,owner}.service.ts
└── utils/booking-closure.util.ts
test/uc19-notification-audience-live-db.e2e-spec.ts     # mới
```

**Structure Decision**: Sửa tại chỗ, không thêm module.

## Complexity Tracking

Không có vi phạm.
