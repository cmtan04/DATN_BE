# Implementation Plan: Thông báo đẩy có nội dung thật và mở đúng màn

**Branch**: `016-push-content-target` | **Date**: 2026-12-23 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/016-push-content-target/spec.md`

## Summary

Thêm hai cột trống được vào `tb_notification`, để nơi tạo thông báo ghi mã đơn hoặc mã địa điểm, rồi đưa chúng cùng nội dung thật vào thông báo đẩy. Lý do ở [research.md](research.md).

## Technical Context

**Language/Version**: TypeScript 5.7, Node.js

**Primary Dependencies**: NestJS 11, TypeORM 0.3, `firebase-admin` 13. Không thêm dependency.

**Storage**: MySQL 8.0 InnoDB; thêm 2 cột ([data-model.md](data-model.md))

**Testing**: Jest 30, Supertest; live E2E trên MySQL local với schema tạm

**Target Platform**: Backend một instance

**Project Type**: web-service

**Performance Goals**: Không thêm truy vấn, trừ một lần đọc mã đơn khi báo kết quả hoàn tiền

**Constraints**: Không sửa `package.json`, `.env`; không chạy migration trên schema chính khi chưa được duyệt; không gửi FCM thật trong test

**Scale/Scope**: 2 user story, 12 yêu cầu, chỉ `be-datn`

## Constitution Check

| Nguyên tắc | Kết quả |
|---|---|
| I. Phân tầng | Đạt. Vẫn qua `NotificationWriter`, đẩy bằng sự kiện sau commit |
| II. Toàn vẹn giao dịch | Đạt. Không đổi khóa, trạng thái đơn hay tiền; gửi FCM ngoài giao dịch |
| III. Bảo mật | Đạt. Không đẩy thông tin tài khoản (A-01); mã đơn không cấp quyền; log không đổi |
| IV. Schema | Đạt. Migration có `up`, `down`; vẫn 25 bảng; cập nhật Swagger |
| V. Đơn giản, có test | Đạt. Không thêm lớp hay bảng |

Kiểm tra lại sau thiết kế: đạt.

## Blast radius

`bookingNotifications` có 8 nơi gọi (gián tiếp 2 bậc), `mapResponse` có 6. Các thay đổi chạm `BookingProcessService` (vùng thanh toán) nhưng chỉ thêm một trường vào dữ liệu thông báo. Vì chạm vùng thanh toán, cần duyệt rõ ở Gate 2.

## Project Structure

### Documentation (this feature)

```text
specs/016-push-content-target/
├── spec.md, plan.md, research.md, data-model.md, quickstart.md, tasks.md
├── contracts/notification-target.md
└── checklists/{requirements,privacy-api}.md
```

### Source Code (repository root)

```text
src/
├── entities/notifications.entity.ts                   # 2 cột
├── migrations/1798675200000-notification-target.ts    # mới
├── dtos/notification.dto.ts                           # 2 trường
├── repositories/notification.repository.ts            # ghi, đọc
├── services/notification-push.service.ts              # nội dung, ưu tiên, dữ liệu
├── services/notification-writer.service.ts            # tạo, hủy, hết hạn
├── services/{booking,bookingProcess,booking-closure,location-question}.service.ts
├── services/admin/admin-moderation.service.ts         # hoàn tiền
└── utils/booking-closure.util.ts                      # hoàn tất
test/uc16-push-target-live-db.e2e-spec.ts              # mới
test/uc02-notifications-live.e2e-spec.ts               # chạy thêm migration mới
```

**Structure Decision**: Sửa tại chỗ, không thêm module.

## Complexity Tracking

Không có vi phạm.
