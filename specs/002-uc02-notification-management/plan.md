# Implementation Plan: Quản lý thông báo cá nhân (UC-02)

**Branch**: 002-uc02-notification-management | **Date**: 2026-12-17 | **Spec**: [spec.md](spec.md)

**Input**: Đặc tả UC-02 đã chốt Q-01 và Q-02.

## Summary

Hoàn thiện danh sách cá nhân, đánh dấu đã đọc, SSE cho Web/CMS và FCM Android/iOS tại backend. Bảo toàn contract cũ, lưu lịch sử trong giao dịch nghiệp vụ và gửi ra ngoài sau commit. Bốn nhóm push đã duyệt gồm thanh toán thành công, hết hạn giữ chỗ, hủy đơn và kết quả hồ sơ Chủ cơ sở. Triển khai ứng dụng mobile và nghiệm thu thiết bị thật theo sau hợp đồng backend.

## Technical Context

**Language/Version**: TypeScript 5.7, NestJS 11 trên Node.js theo baseline repo.

**Primary Dependencies**: TypeORM 0.3, typeorm-transactional, EventEmitter2, RxJS và Nodemailer hiện có. Thêm Firebase Admin SDK để gửi FCM sau khi được duyệt sửa package.json và lockfile.

**Storage**: MySQL 8.0/InnoDB. Migration có phiên bản trên tb_notification và tb_user_device_token. Giữ dữ liệu cũ, không thêm bảng.

**Testing**: Jest, Supertest và MySQL test riêng. Mô phỏng FCM/SMTP và xác minh giao thức, lỗi, race. Nghiệm thu push thật trên Android/iOS trong đợt tích hợp app.

**Target Platform**: Backend của Web Portal, Web CMS và Mobile App.

**Project Type**: NestJS REST + SSE. Thay đổi có phạm vi be-datn.

**Performance Goals**: Theo SRS NFR-02, trung bình REST dưới 500 ms và phát SSE dưới 1 giây trong ca nghiệm thu. Báo cấu hình môi trường khi đo.

**Constraints**: Bảo toàn dữ liệu và kiểu trả mặc định. Tách lời gọi FCM/SMTP khỏi giao dịch, không kích hoạt schema synchronize trong nghiệm thu. Không đưa dữ liệu nhạy cảm vào payload và log. Giữ hợp đồng thanh toán và phạm vi đã chốt tại Gate 0.

**Scale/Scope**: Bốn UC backend, ba client đang dùng chung API. SSE dùng bus trong tiến trình như baseline. Lịch sử MySQL là nguồn khôi phục khi nối lại. Mở rộng đồng bộ SSE giữa nhiều replica hoặc hệ thống hàng đợi bền vững là công việc riêng.

## Constitution Check

| Principle | Trước thiết kế | Sau thiết kế |
| --- | --- | --- |
| I. Kiến trúc phân tầng | Dùng controller, service và repository sẵn có | Orchestrator điều phối ghi trạng thái và lịch sử, listener sau commit xử lý SSE/FCM/SMTP riêng |
| II. Toàn vẹn giao dịch | Bảo toàn khóa slot, thanh toán và idempotency PayOS | Khóa chuyển trạng thái thắng một lần. Scheduler dùng row-skip lock theo từng đơn trong transaction riêng, kiểm tra lại trạng thái/điều kiện hết hạn trước khi nhả slot. Upsert thiết bị nguyên tử, lịch sử cùng giao dịch. Không gọi FCM/SMTP trong giao dịch |
| III. Xác thực và riêng tư | Kế thừa rule User/Owner/Admin và phạm vi client/cms | SSE kiểm tra access session theo tài khoản, role, aud và jti. REST ghi theo chủ sở hữu. Push chỉ chứa tín hiệu chung. Không log token |
| IV. Schema và contract | Hai bảng sẵn có và migration TypeORM | Migration có kiểm thử dữ liệu cũ, chạy lại được nếu dừng giữa hai DDL và chặn down nếu có xung đột collation. OpenAPI ghi rõ hai response của danh sách |
| V. Kiểm chứng | Dùng test harness sẵn có | Unit, E2E mô phỏng, MySQL kiểm tra đồng thời, build và lint toàn repo là điều kiện đóng backend. Báo lint baseline riêng, không đánh dấu đạt khi còn lỗi. Nghiệm thu live FCM riêng |

Thiết kế qua kiểm tra constitution. Khi triển khai, trace lại các chỗ sửa. Nếu vùng auth, payment hoặc identity bị tác động, rủi ro cao hoặc trên 15 caller, dừng để xin duyệt phạm vi ảnh hưởng theo flow sau Gate 2. Thay đổi cấu hình được bảo vệ và chạy migration cần phê duyệt theo quy định repo.

## Project Structure

### Documentation (this feature)

```text
specs/002-uc02-notification-management/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
└── contracts/
    ├── notifications-api.md
    └── notification-events.md
```

### Source Code (repository root)

```text
src/
├── controllers/notification.controller.ts
├── dtos/notification.dto.ts
├── entities/notifications.entity.ts
├── entities/user_device_token.entity.ts
├── repositories/notification.repository.ts
├── services/notification.service.ts
├── services/booking.service.ts
├── services/bookingProcess.service.ts
├── services/payment.service.ts
├── services/admin/owner.service.ts
├── services/location-review.service.ts
├── common/jwt/stream-auth.service.ts
├── modules/notification.module.ts
└── migrations/
test/
```

**Structure Decision**: Đặt các thay đổi tại module hiện có. Chỉ thêm adapter FCM và listener điều phối cần thiết trong tầng service. Kiểm thử tại src và test theo harness đã có. Các điểm tái sử dụng và giới hạn phát hiện được ghi trong [research.md](research.md).

**Design outputs**: [Mô hình dữ liệu](data-model.md) · [REST/SSE](contracts/notifications-api.md) · [Ma trận sự kiện](contracts/notification-events.md) · [Hướng dẫn kiểm thử](quickstart.md)
