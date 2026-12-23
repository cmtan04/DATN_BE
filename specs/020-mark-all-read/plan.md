# Implementation Plan: Đánh dấu tất cả thông báo là đã đọc

**Branch**: `020-mark-all-read` | **Date**: 2026-12-24 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/020-mark-all-read/spec.md`

## Summary

Thêm `PATCH /notifications/read-all`: một câu `UPDATE` cho mọi thông báo chưa đọc của người dùng và phía trong token, trả số dòng đã đổi. Lý do ở [research.md](research.md).

## Technical Context

**Language/Version**: TypeScript 5.7, Node.js

**Primary Dependencies**: NestJS 11, TypeORM 0.3.30. Không thêm dependency.

**Storage**: MySQL 8.0 InnoDB, bảng `tb_notification`; không migration ([data-model.md](data-model.md))

**Testing**: Jest 30, Supertest; live E2E trên MySQL local với schema tạm

**Target Platform**: Backend một instance

**Project Type**: web-service

**Performance Goals**: 1.000 thông báo dưới 1 giây trên máy phát triển (SC-003)

**Constraints**: Contract chỉ thêm; không sửa `package.json`, `.env`; không chạy test trên schema chính

**Scale/Scope**: 2 user story, 7 yêu cầu, 1 API, chỉ `be-datn`

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Nguyên tắc | Kết quả |
|---|---|
| I. Phân tầng | Đạt. Controller → service → repository như API đọc từng cái |
| II. Toàn vẹn giao dịch | Đạt. Một câu lệnh, không chạm đơn hay tiền |
| III. Bảo mật | Đạt. `id` và `aud` lấy từ token; guard toàn cục giữ nguyên |
| IV. Schema, contract | Đạt. Không đổi schema; có Swagger |
| V. Đơn giản, có test | Đạt. Không lớp mới ngoài một DTO phản hồi; có test cho lọc phía |

Kiểm tra lại sau thiết kế: đạt.

## Blast radius

Chỉ thêm hàm và route mới. `visibleTo` chỉ nhận thêm một trường tùy chọn trong kiểu, nên hai nơi đang gọi không đổi hành vi. Không chạm vùng auth, thanh toán.

## Phát hành

Phát hành backend trước các client. Client mới gọi backend cũ sẽ nhận 404.

## Project Structure

### Documentation (this feature)

```text
specs/020-mark-all-read/
├── spec.md, plan.md, research.md, data-model.md, quickstart.md, tasks.md
├── contracts/mark-all-read.md
└── checklists/{requirements,api}.md
```

### Source Code (repository root)

```text
src/
├── repositories/notification.repository.ts   # markAllRead
├── services/notification.service.ts          # markAllCurrentUserNotificationsRead
├── controllers/notification.controller.ts    # PATCH read-all
└── dtos/notification.dto.ts                  # MarkAllReadResponseDto
test/uc20-mark-all-read-live-db.e2e-spec.ts   # mới
```

**Structure Decision**: Sửa tại chỗ, không thêm module.

## Complexity Tracking

Không có vi phạm.
