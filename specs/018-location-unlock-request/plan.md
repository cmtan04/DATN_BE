# Implementation Plan: Yêu cầu mở khóa và sửa địa điểm đang bị khóa

**Branch**: `018-location-unlock-request` | **Date**: 2026-12-23 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/018-location-unlock-request/spec.md`

## Summary

Lưu lý do khóa trên địa điểm, thêm bảng yêu cầu mở khóa, API chi tiết cho chủ cơ sở và Quản trị viên, API gửi, xem, từ chối yêu cầu. Mở khóa vẫn qua API đang có và tự chấp nhận yêu cầu đang chờ. Thêm quy tắc ảnh/video và ảnh bìa. Lý do ở [research.md](research.md).

## Technical Context

**Language/Version**: TypeScript 5.7, Node.js

**Primary Dependencies**: NestJS 11, TypeORM 0.3, `typeorm-transactional`, `class-validator`. Không thêm dependency.

**Storage**: MySQL 8.0 InnoDB; thêm 1 bảng, 2 cột, 1 migration

**Testing**: Jest 30, Supertest; live E2E trên MySQL local với schema tạm

**Target Platform**: Backend một instance, chạy sau ngrok

**Project Type**: web-service

**Performance Goals**: Như các API danh sách quản lý hiện có; hàng đợi có chỉ mục theo trạng thái

**Constraints**: Contract chỉ thêm, trừ quy tắc `media` mới; không sửa `package.json`, `.env`; không chạy migration trên schema chính

**Scale/Scope**: 4 user story, 17 yêu cầu, chỉ `be-datn`

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Nguyên tắc | Kết quả |
|---|---|
| I. Phân tầng | Đạt. Controller → `LocationUnlockService` → `LocationUnlockRepository`; thông báo qua `NotificationWriter` |
| II. Toàn vẹn giao dịch | Đạt. Khóa dòng địa điểm, `READ COMMITTED`, không gọi dịch vụ ngoài trong giao dịch |
| III. Bảo mật | Đạt. Role và audience ở mọi API mới; kiểm tra chủ sở hữu; trường khóa không có ở API công khai |
| IV. Schema | **Cần sửa hiến pháp**: 25 → 26 bảng (C-01). Bảng mới có cột audit và xóa mềm, migration có `up`, `down`; cập nhật Swagger |
| V. Đơn giản, có test | Đạt. Theo khuôn của module câu hỏi; không thêm API chấp nhận riêng |

Kiểm tra lại sau thiết kế: chỉ còn C-01, chờ duyệt ở GATE 2.

**Phạm vi ảnh hưởng**: `AdminModerationService.updateLocationStatus` chỉ được `AdminBookingService.updateLocationStatus` gọi; luồng hủy đơn khi khóa (UC-13) là ca hồi quy bắt buộc. `getLocationDetail` được API công khai và lúc tạo địa điểm dùng. Truy vấn đơn trong `booking.repository.ts` chỉ đổi điều kiện chọn ảnh bìa. Không chạm thanh toán hay đăng nhập.

## Project Structure

### Documentation (this feature)

```text
specs/018-location-unlock-request/
├── spec.md, plan.md, research.md, data-model.md, quickstart.md, tasks.md
├── contracts/location-unlock-api.md
└── checklists/{requirements,unlock}.md
```

### Source Code (repository root)

```text
.specify/memory/constitution.md                          # 26 bảng (C-01)
src/
├── assets/enum/{notification,location}.enum.ts          # loại thông báo, trạng thái yêu cầu
├── entities/location/location.entity.ts                 # lockReason, lockedAt
├── entities/location/location_unlock_request.entity.ts  # mới
├── migrations/1798761600000-location-unlock-request.ts  # mới
├── data-source.ts, app.module.ts                        # đăng ký
├── common/validators/validators.ts                      # quy tắc bộ tệp
├── dtos/location-unlock.dto.ts                          # mới
├── dtos/location/{createLocation,updateLocation,getLocations}.dto.ts
├── dtos/input-rules.dto.spec.ts
├── repositories/{location,booking,location-unlock}.repository.ts
├── services/location-unlock.service.ts                  # mới
├── services/{owner,admin}/location.service.ts           # chi tiết
├── services/admin/admin-moderation.service.ts           # lưu lý do, chấp nhận yêu cầu
├── services/admin/admin-booking.service.ts              # truyền adminId
├── controllers/{owner,admin}/location.controller.ts     # GET :id
├── controllers/{owner/owner-unlock,admin/admin-unlock}.controller.ts  # mới
├── services/notification-push.service.ts (+ .spec.ts)   # đẩy loại thông báo mới
├── modules/admin.module.ts                              # import module mới
└── modules/location-unlock.module.ts                    # mới
test/uc17-location-unlock-live-db.e2e-spec.ts            # mới
docs/{task.md,usecase-audit.md}
specs/{007-uc07-owner-management,010-uc10-admin-moderation-refunds}/contracts/  # dẫn sang contract mới
```

**Structure Decision**: Module riêng theo đúng khuôn `location-question`; phần còn lại sửa tại chỗ.

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|---|---|---|
| Bảng thứ 26 | Cần lịch sử yêu cầu, người và thời điểm xử lý | Ghi vào `tb_location` mất lịch sử (R4) |
