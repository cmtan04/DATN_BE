# Implementation Plan: Bổ sung phần backend còn thiếu cho giao diện CMS và mobile hiện tại

**Branch**: `014-cms-ui-gaps` | **Date**: 2026-12-23 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/014-cms-ui-gaps/spec.md`

## Summary

Thêm sửa, bật/tắt, xóa tiện ích; trạng thái cho loại hình; tìm và sắp xếp khoản hoàn; lọc trạng thái địa điểm; sắp xếp người dùng; số lượt đánh giá. Mở rộng các route hiện có, chỉ thêm hai route mới. Lý do ở [research.md](research.md).

## Technical Context

**Language/Version**: TypeScript 5.7, Node.js

**Primary Dependencies**: NestJS 11, TypeORM 0.3, `typeorm-transactional`. Không thêm dependency.

**Storage**: MySQL 8.0 InnoDB, giữ tương thích TiDB; 0 bảng mới, 3 cột mới ([data-model.md](data-model.md))

**Testing**: Jest 30, Supertest; live E2E trên MySQL local với schema tạm

**Target Platform**: Backend một instance, chạy sau ngrok

**Project Type**: web-service

**Performance Goals**: Mỗi trang danh sách thêm tối đa một truy vấn

**Constraints**: Không đổi nghĩa trường đang có; không sửa `package.json`, `.env`; không chạy migration trên schema chính

**Scale/Scope**: 5 user story, 17 yêu cầu, chỉ `be-datn`

## Constitution Check

| Nguyên tắc | Kết quả |
|---|---|
| I. Phân tầng | Đạt. Controller → service → repository; `AdminModerationService` giữ cách truy vấn sẵn có |
| II. Toàn vẹn giao dịch | Đạt. Gắn và xóa tiện ích dùng khóa dòng; không gọi dịch vụ ngoài |
| III. Bảo mật | Đạt. Route ghi cần `ADMIN` + `cms`; DTO kiểm mọi đầu vào; trạng thái không lộ ở route công khai |
| IV. Schema | Đạt. Một migration có `up`, `down`; vẫn 24 bảng. `tb_service` vốn không có cột audit, không mở rộng ở đây |
| V. Đơn giản, có test | Đạt. Dùng lại `lockFirstRow`, `contains`, `ANY_CASE`, mẫu `getThumbnails` |

Kiểm tra lại sau thiết kế: không có vi phạm.

## Project Structure

### Documentation (this feature)

```text
specs/014-cms-ui-gaps/
├── spec.md, plan.md, research.md, data-model.md, quickstart.md, tasks.md
├── contracts/ui-gaps-api.md
└── checklists/{requirements,api}.md
```

### Source Code (repository root)

```text
src/
├── migrations/1798502400000-catalog-status.ts            # mới
├── entities/service.entity.ts, location/location_type.entity.ts
├── dtos/service/service.dto.ts, location/getLocations.dto.ts
├── dtos/admin/{moderation,location,user}.dto.ts
├── controllers/service.controller.ts, admin/location.controller.ts, owner/location.controller.ts
├── services/service.service.ts, admin/{admin-moderation,admin-user,location}.service.ts, owner/location.service.ts
├── repositories/{service,location}.repository.ts
└── utils/refund.util.ts                                  # tách refundCheckInAt
test/uc14-ui-gaps-live-db.e2e-spec.ts                     # mới
```

**Structure Decision**: Giữ cấu trúc NestJS hiện có, không thêm module.

## Complexity Tracking

Không có vi phạm cần giải trình.
