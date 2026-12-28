# Implementation Plan: Danh mục lỗi chung

**Branch**: `022-error-catalog` | **Date**: 2026-12-24 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/022-error-catalog/spec.md`

## Summary

Mọi lỗi được tạo bằng `appError(code)` từ một danh mục duy nhất. Một filter toàn cục đưa lỗi của khung và lỗi lạ về cùng dạng. `ValidationPipe` trả lỗi theo trường bằng tiếng Việt. Phản hồi cũ giữ nguyên, chỉ thêm `code` và `errors`.

## Technical Context

**Language/Version**: TypeScript 5.7

**Primary Dependencies**: NestJS 11, class-validator 0.15, @nestjs/swagger 11. Không thêm phụ thuộc.

**Storage**: N/A, không đổi schema

**Testing**: Jest 30, Supertest

**Target Platform**: Node.js server

**Project Type**: web-service

**Performance Goals**: không thêm truy vấn hay lời gọi ngoài khi trả lỗi

**Constraints**: giữ trạng thái, trường cũ và lớp exception (FR-010, FR-011)

**Scale/Scope**: 290 lệnh tạo exception trong 39 tệp

## Constitution Check

| Nguyên tắc | Đánh giá |
|---|---|
| I. Phân tầng | Đạt. `src/common/errors` không phụ thuộc tầng nào. |
| II. Giao dịch và đặt chỗ | Đạt. Chỉ đổi cách tạo lỗi, không đổi thời điểm ném hay khóa. |
| III. Bảo mật | Đạt. Bớt lộ câu gốc và tên cấu hình; nhật ký vẫn che tham số SQL. |
| IV. Hợp đồng API | Đạt. Thay đổi chỉ thêm trường; Swagger được cập nhật. |
| V. Đơn giản | Đạt. Không thêm phụ thuộc; dùng luật ESLint có sẵn. |

Kiểm tra lại sau thiết kế: vẫn đạt.

## Project Structure

### Documentation (this feature)

```text
specs/022-error-catalog/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/error-response.md
├── checklists/
└── tasks.md
```

### Source Code (repository root)

```text
src/
├── common/
│   ├── errors/
│   │   ├── error-catalog.ts          # mới: ERRORS, ErrorCode
│   │   ├── app-error.ts              # mới: appError()
│   │   ├── app-error.spec.ts         # mới: danh mục và appError
│   │   ├── validation-error.ts       # mới: exceptionFactory
│   │   ├── validation-error.spec.ts  # mới
│   │   └── error-response.dto.ts     # mới: Swagger
│   └── filters/
│       ├── app-exception.filter.ts       # thay query-failed.filter.ts
│       └── app-exception.filter.spec.ts  # thay query-failed.filter.spec.ts
├── app.module.ts, main.ts, swagger.config.ts
├── common/validators/validators.ts   # câu mật khẩu, số điện thoại
├── dtos/                             # câu riêng tiếng Anh hoặc không dấu
└── 39 tệp đang tạo exception
eslint.config.mjs                     # tệp bảo vệ: thêm một luật
test/uc22-error-catalog.e2e-spec.ts   # mới
```

**Structure Decision**: giữ cấu trúc hiện có, thêm một thư mục `src/common/errors`.

## Rủi ro

| Rủi ro | Cách giảm |
|---|---|
| Chạm mã đăng nhập và thanh toán | Giữ lớp và trạng thái; chạy lại toàn bộ kiểm thử sau mỗi nhóm tệp |
| Đổi nhầm trạng thái khi chuyển | So số lượng theo từng lớp trước và sau; kiểm tra diff từng tệp |
| Xung đột với nhánh khác đang mở | Rebase trên `origin/develop` trước khi bàn giao |
