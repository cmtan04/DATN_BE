# Implementation Plan: Tài khoản mới và lọc theo loại hình, khu vực cho thống kê Admin

**Branch**: `017-admin-report-filters` | **Date**: 2026-12-23 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/017-admin-report-filters/spec.md`

## Summary

Ba API thống kê Admin nhận thêm `locationTypeId`, `province`; tổng quan trả thêm `newUsers`, `newOwners`; thêm một API trả danh sách tỉnh. Mọi bộ lọc địa điểm được đổi một lần thành danh sách id, rồi các phép tính hiện có dùng chung danh sách đó. Lý do ở [research.md](research.md).

## Technical Context

**Language/Version**: TypeScript 5.7, Node.js

**Primary Dependencies**: NestJS 11, TypeORM 0.3, `class-validator`. Không thêm dependency.

**Storage**: MySQL 8.0 InnoDB; không đổi schema, không có migration

**Testing**: Jest 30, Supertest; live E2E trên MySQL local với schema tạm

**Target Platform**: Backend một instance, chạy sau ngrok

**Project Type**: web-service

**Performance Goals**: 5.000 đơn trong một năm, có bộ lọc: dưới 1 giây mỗi lượt

**Constraints**: API của Chủ cơ sở và mọi trường đang có giữ nguyên; không sửa `package.json`, `.env`

**Scale/Scope**: 3 user story, 10 yêu cầu, chỉ `be-datn`

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Nguyên tắc | Kết quả |
|---|---|
| I. Phân tầng | Đạt. Controller → `ReportService`; service này vốn dùng thẳng repository của TypeORM, giữ nguyên cách đó |
| II. Toàn vẹn giao dịch | Đạt. Chỉ đọc |
| III. Bảo mật | Đạt. Role `ADMIN`, audience `cms`; giá trị lọc luôn là tham số, không ghép vào câu SQL |
| IV. Schema và contract | Đạt. Không đổi schema; contract chỉ thêm; cập nhật Swagger và contract UC-08 |
| V. Đơn giản, có test | Đạt. Không thêm service hay module; test live cho số tính tay |

Kiểm tra lại sau thiết kế: không vi phạm.

**Phạm vi ảnh hưởng**: `ReportService` chỉ được `AdminReportController` và `OwnerReportController` gọi. Các hàm riêng dùng chung cho cả hai vai trò (`sumMoney`, `sumPayouts`) đổi tham số nên ca UC-08 của Chủ cơ sở là ca hồi quy bắt buộc. Có chạm cách cộng doanh thu, không chạm luồng thanh toán.

## Project Structure

### Documentation (this feature)

```text
specs/017-admin-report-filters/
├── spec.md, plan.md, research.md, data-model.md, quickstart.md, tasks.md
├── contracts/admin-report-filters-api.md
└── checklists/{requirements,reporting}.md
```

### Source Code (repository root)

```text
src/
├── dtos/report.dto.ts                          # AdminReportQueryDto
├── dtos/input-rules.dto.spec.ts                # ca kiểm dữ liệu vào
├── controllers/admin/admin-report.controller.ts # DTO mới, GET reports/provinces
├── services/report.service.ts                  # danh sách id, tài khoản mới, tỉnh
└── services/report.service.spec.ts
test/uc08-live-db.e2e-spec.ts                   # thêm ca bộ lọc, tài khoản mới, tỉnh
docs/{task.md,usecase-audit.md}
specs/008-uc08-reports-and-dashboard/contracts/uc08-reports-and-dashboard.md  # dẫn sang contract mới
specs/011-srs-alignment/contracts/srs-alignment-api.md                         # như trên
```

**Structure Decision**: Sửa tại chỗ; không tạo module mới.

## Complexity Tracking

Không có vi phạm.
