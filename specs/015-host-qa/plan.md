# Implementation Plan: Hỏi đáp công khai với chủ phòng và mở số điện thoại sát ngày nhận phòng

**Branch**: `015-host-qa` | **Date**: 2026-12-23 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/015-host-qa/spec.md`

## Summary

Thêm hỏi đáp công khai theo địa điểm (một bảng, năm route) và một quy tắc chung quyết định khi nào thông tin liên hệ được trả ra, áp dụng ở mọi nơi khách và Chủ cơ sở đọc được. Lý do ở [research.md](research.md).

## Technical Context

**Language/Version**: TypeScript 5.7, Node.js

**Primary Dependencies**: NestJS 11, TypeORM 0.3, `typeorm-transactional`. Không thêm dependency.

**Storage**: MySQL 8.0 InnoDB; 1 bảng mới ([data-model.md](data-model.md))

**Testing**: Jest 30, Supertest; live E2E trên MySQL local với schema tạm

**Target Platform**: Backend một instance, chạy sau ngrok

**Project Type**: web-service

**Performance Goals**: Danh sách khách hàng thêm tối đa một truy vấn mỗi trang

**Constraints**: Code bắt đầu sau khi 014 vào `develop` (cần `refundCheckInAt`); không sửa `package.json`, `.env`; không chạy migration trên schema chính

**Scale/Scope**: 3 user story, 16 yêu cầu, chỉ `be-datn`

## Constitution Check

| Nguyên tắc | Kết quả |
|---|---|
| I. Phân tầng | Đạt. Controller → service → repository; thông báo qua `NotificationWriter` |
| II. Toàn vẹn giao dịch | Đạt. Khóa dòng khi đếm giới hạn và khi trả lời; thông báo gửi sau commit |
| III. Bảo mật | Đạt. Thu hẹp dữ liệu cá nhân trả ra; kiểm tra sở hữu; role và audience `cms` |
| IV. Schema | **Cần sửa hiến pháp**: 24 → 25 bảng (C-01). Bảng mới có cột audit và xóa mềm, migration có `up`, `down` |
| V. Đơn giản, có test | Đạt. Hai hàm thuần, dùng lại mẫu của đánh giá |

Kiểm tra lại sau thiết kế: còn C-01, chờ duyệt ở Gate 2.

## Project Structure

### Documentation (this feature)

```text
specs/015-host-qa/
├── spec.md, plan.md, research.md, data-model.md, quickstart.md, tasks.md
├── contracts/host-qa-api.md
└── checklists/{requirements,privacy}.md
```

### Source Code (repository root)

```text
src/
├── entities/location/location_question.entity.ts           # mới
├── data-source.ts                                          # đăng ký entity
├── migrations/1798588800000-location-question.ts           # mới
├── utils/{contact-visibility,contact-filter}.util.ts       # mới
├── utils/customer-stats.util.ts                            # ẩn liên hệ theo khách
├── dtos/location-question.dto.ts                           # mới
├── repositories/location-question.repository.ts            # mới
├── services/location-question.service.ts                   # mới
├── controllers/location-question.controller.ts             # mới: khách
├── controllers/owner/owner-question.controller.ts          # mới
├── controllers/admin/admin-question.controller.ts          # mới
├── modules/location-question.module.ts                     # mới
├── services/{booking,report,notification-push}.service.ts, owner/owner-booking.service.ts
├── repositories/location.repository.ts                     # bỏ số ở trang công khai
└── dtos/{booking,location/getLocations}.dto.ts, assets/enum/notification.enum.ts
test/uc15-host-qa-live-db.e2e-spec.ts                       # mới
```

**Structure Decision**: Một module mới cho hỏi đáp; phần liên hệ sửa tại chỗ.

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| Bảng thứ 25 | Câu hỏi không có đơn đặt và điểm sao | `tb_location_review` bắt buộc `bookingId` duy nhất và `rating` |
