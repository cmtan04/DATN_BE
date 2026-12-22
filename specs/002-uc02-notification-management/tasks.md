---
description: "Implementation tasks for UC-02 Notification Management"
---

# Tasks: Quản lý thông báo cá nhân (UC-02)

**Input**: specs/002-uc02-notification-management/

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)

**Tests**: Unit, E2E hợp đồng và MySQL test theo spec. Unit/E2E của từng story được viết trước phần triển khai. Worktree hiện ở trước Gate 2.

**Organization**: Một phase mỗi user story. [P] là tác vụ có thể làm song song trong phase sau khi hoàn tất phụ thuộc.

## Format: ID, P, Story, mô tả và đường dẫn

Mỗi mục có id T###, nhãn [P] nếu làm song song và [USn] trong phase của user story. Mọi đường dẫn bên dưới tính từ root backend.

## Phase 1: Setup

**Purpose**: Chuẩn bị kiểm chứng và xác nhận phạm vi sửa.

- [X] T001 Kiểm tra quyết định Gate 2, protected files, baseline build/lint/test và các điểm trace có lĩnh vực auth/payment hoặc rủi ro cao. Hoàn tất phê duyệt phạm vi ảnh hưởng theo flow trước khi sửa src/common/jwt/stream-auth.service.ts, src/services/payment.service.ts và src/services/bookingProcess.service.ts. Ghi evidence theo specs/002-uc02-notification-management/quickstart.md.
- [X] T002 Chuẩn bị fixture MySQL riêng bằng test/live-db-helper.cjs. Tạo kịch bản kiểm thử migration up/down, kiểm tra xung đột collation trước rollback, lỗi ngắt giữa hai ALTER rồi chạy lại an toàn, dữ liệu lịch sử và các unique key trong test/uc02-notifications-live.e2e-spec.ts. Không sử dụng DB thật của ứng dụng. [FR-010, SC-001, SC-004, SC-005]

## Phase 2: Foundational

**Purpose**: Schema tương thích cho tất cả user stories.

- [X] T003 Cập nhật src/entities/notifications.entity.ts theo [data-model.md](data-model.md), mục tb_notification, cho TBNotification.id, TBNotification.userId, TBNotification.title, TBNotification.message, TBNotification.isRead, TBNotification.createdAt, TBNotification.updatedAt, TBNotification.deletedAt, TBNotification.type và TBNotification.eventKey. Bổ sung UQ_NOTIFICATION_USER_EVENT, giữ các index người dùng hiện có. [FR-001, FR-005, FR-010]
- [X] T004 [P] Cập nhật src/entities/user_device_token.entity.ts theo [data-model.md](data-model.md), mục tb_user_device_token, cho TBUserDeviceToken.id, TBUserDeviceToken.userId, TBUserDeviceToken.platform, TBUserDeviceToken.token, TBUserDeviceToken.provider, TBUserDeviceToken.registrationVersion và TBUserDeviceToken.deletedAt. Giữ UQ_USER_DEVICE_TOKEN_TOKEN và IDX_USER_DEVICE_TOKEN_USER theo mô hình. [FR-007, FR-009, FR-010]
- [X] T005 Tạo src/migrations/1797465600000-uc02-notification-delivery.ts theo [data-model.md](data-model.md) sau T003/T004. Migration giữ bản ghi trước UC-02, seed mặc định cho loại và provider, xác minh so sánh token chính xác, có preflight down khi có xung đột và kiểm tra trạng thái từng bảng để chạy lại sau DDL gián đoạn. Giữ các migration sẵn có. Chạy fixture T002 trên DB test khi được duyệt. [FR-001, FR-005, FR-007, FR-010]

**Checkpoint**: Schema và fixture tương thích. Các hợp đồng cũ vẫn có thể đọc dữ liệu.

## Phase 3: User Story 1 - Xem thông báo cá nhân và số chưa đọc (Priority: P1) — MVP

**Goal**: Hai dạng dữ liệu tương thích, bộ đếm và thông báo chỉ của tài khoản hiện tại.

**Independent Test**: Hai tài khoản, kết quả rỗng, dữ liệu cũ, tie-break và bộ đếm cùng snapshot.

### Tests for User Story 1

- [X] T006 [P] [US1] Viết unit test thứ tự, tách user, dữ liệu cũ, xóa mềm và count cùng tập dữ liệu trong src/repositories/notification.repository.spec.ts. [FR-001, FR-002, SC-001]
- [X] T007 [P] [US1] Viết contract và HTTP E2E trong test/uc02-notifications.e2e-spec.ts cho mảng cũ, true/false/invalid, count=0, kiểm thử 401 và cách ly hai tài khoản. [FR-001, FR-002, SC-001]

### Implementation for User Story 1

- [X] T008 [US1] Cập nhật mapping và query cùng snapshot trong src/repositories/notification.repository.ts cho TBNotification.userId, TBNotification.isRead, TBNotification.createdAt, TBNotification.id, TBNotification.deletedAt và TBNotification.type theo [data-model.md](data-model.md). Giữ DTO item cũ và thêm type trong src/dtos/notification.dto.ts. [FR-001, FR-002]
- [X] T009 [US1] Bổ sung cờ includeUnreadCount và hai dạng 200 trong src/services/notification.service.ts và src/controllers/notification.controller.ts. Chú giải OpenAPI cho dạng mảng/đối tượng, 400 sai cờ và 401. Chạy T006/T007. [FR-001, FR-002]

**Checkpoint**: US1 có thể nghiệm thu riêng, kể cả với client chưa cập nhật.

## Phase 4: User Story 2 - Đánh dấu thông báo đã đọc (Priority: P1)

**Goal**: Mỗi mục đổi trạng thái một lần, xác định rõ 404/403 và count không bị giảm sai.

**Independent Test**: Đọc hai lần, thử cùng lúc, thử ID không tồn tại và ID của người khác.

### Tests for User Story 2

- [X] T010 [P] [US2] Viết unit case quyền sở hữu và idempotency trong src/services/notification.service.spec.ts. [FR-003, SC-002]
- [X] T011 [P] [US2] Thêm nhánh 400/401/403/404 và gọi lặp vào test/uc02-notifications.e2e-spec.ts. Thêm cập nhật cạnh tranh trên DB thật trong test/uc02-notifications-live.e2e-spec.ts. [FR-003, SC-002]

### Implementation for User Story 2

- [X] T012 [US2] Giữ mã lỗi và bản ghi trả về, dùng điều kiện cập nhật theo TBNotification.id, TBNotification.userId, TBNotification.isRead và TBNotification.deletedAt trong src/repositories/notification.repository.ts và src/services/notification.service.ts như [data-model.md](data-model.md). Chạy T010/T011. [FR-003]

**Checkpoint**: Đánh dấu lặp hoặc song song giữ đúng số chưa đọc.

## Phase 5: User Story 3 - SSE cho Web và CMS (Priority: P2)

**Goal**: Lịch sử được ghi trong giao dịch, phiên đúng nhận tín hiệu sau commit, khôi phục qua danh sách.

**Independent Test**: Cùng user hai phiên và user khác, tạo một chuyển trạng thái đã commit, thử rollback, lặp, hết hạn phiên và thu hồi.

### Tests for User Story 3

- [X] T013 [US3] Bổ sung case vị trí kiểm tra aud, role, access session, jti, hết hạn, thu hồi từng phiên và toàn user ở src/common/jwt/stream-auth.service.spec.ts và test/uc02-notifications.e2e-spec.ts. Giữ hồi quy payment SSE và auth UC-01. [FR-004, FR-005, FR-010, SC-003]
- [X] T014 [P] [US3] Viết test điều phối bảng sự kiện, owner/admin recipient, email sau commit, nhánh no-op và lỗi listener trong src/services/notification-lifecycle.spec.ts. [FR-005, FR-006, FR-010, SC-003, SC-004]
- [X] T015 [P] [US3] Bổ sung rollback/replay, hai expiry worker kiểm tra row-skip, giữ transaction riêng và xác minh nhả slot duy nhất khi đua với payment hoặc hủy. Thêm ca callback đã thu tiền đến muộn giữ bằng chứng nhưng không gửi thành công nếu thiếu transition xác nhận, và ca truy xuất bù vào test/uc02-notifications-live.e2e-spec.ts. [FR-005, FR-006, SC-003, SC-004]

### Implementation for User Story 3

- [X] T016 [US3] Thêm kiểm tra dành cho luồng thông báo và lifecycle của kết nối ở src/common/jwt/stream-auth.service.ts và src/controllers/notification.controller.ts. Đối chiếu đúng tài khoản, role/audience, jti, expiry và http error. Giữ hành vi helper của payment SSE và không log token. [FR-004, FR-005, FR-010]
- [X] T017 [US3] Cài API ghi notification theo đúng transaction manager và duplicate của đúng index ở src/repositories/notification.repository.ts và src/services/notification.service.ts. Dùng TBNotification.userId, TBNotification.eventKey, TBNotification.type, TBNotification.title, TBNotification.message, TBNotification.isRead và TBNotification.deletedAt theo [data-model.md](data-model.md). Chỉ lên lịch fanout sau commit cho bản ghi mới. [FR-005, FR-006, FR-010]
- [X] T018 [US3] Gắn BOOKING_CREATED vào transaction tạo booking ở src/services/booking.service.ts và wire module cần thiết trong src/modules/booking.module.ts. Chọn khách và Owner của location từ DB, phát sau commit. [FR-005, FR-006]
- [X] T019 [US3] Gắn PAYMENT_SUCCEEDED, HOLD_EXPIRED, BOOKING_CANCELLED và REFUND_REQUESTED ở src/services/bookingProcess.service.ts và src/repositories/booking.repository.ts. Chỉ xử lý đơn hết hạn khi lấy được row-skip lock trong transaction riêng, kiểm tra lại trạng thái/cutoff rồi mới nhả slot. Bảo toàn bằng chứng callback PayOS hợp lệ đến muộn. Chỉ phát thành công nếu có transition xác nhận hợp lệ. Nếu phát hiện luồng tiền đến muộn cần chính sách mới, dừng và trình ở cổng payment. Xử lý webhook lặp, callback thất bại và pending refund dương theo ma trận. [FR-005, FR-006, FR-010, SC-004]
- [X] T020 [US3] Tách email xác nhận từ đường gọi trực tiếp sang listener EventEmitter2 độc lập sau commit ở src/services/payment.service.ts, src/services/bookingProcess.service.ts và src/modules/payment.module.ts. Dùng dữ liệu dẫn xuất từ payment/booking đã lưu, không để lỗi email đi ngược vào transaction hay SSE. [FR-005, FR-006, FR-010]
- [X] T021 [US3] Gắn REVIEW_REPLIED cho lần trả lời đầu tại src/services/location-review.service.ts, src/repositories/location-review.repository.ts và src/modules/location-review.module.ts. Giữ quyền Owner hiện hành, nhận theo tác giả đánh giá, bảo vệ bằng thao tác có điều kiện với trên cùng giao dịch. [FR-005, FR-006]
- [X] T022 [US3] Gắn OWNER_APPLICATION_SUBMITTED cho cả hai đường trong src/services/auth.service.ts, src/services/user.service.ts và src/services/notification.service.ts. Luồng phải cùng ghi lịch sử và phát đúng lần sau commit với applicationId, đúng Admin, giữ đầu ra UC-01. Wire các module liên quan với tránh vòng phụ thuộc. [FR-005, FR-006, FR-010]
- [X] T023 [US3] Gắn OWNER_APPLICATION_DECIDED cho trạng thái chờ hợp lệ ở src/services/admin/owner.service.ts, src/repositories/owner-application.repository.ts và src/repositories/user.repository.ts. Giữ đường chờ legacy, xác định khóa lần quyết định, chỉ thông báo người đăng ký và loại bỏ việc phát trực tiếp trước commit. [FR-005, FR-006, FR-010]
- [X] T024 [US3] Hoàn thiện projection SSE sau commit và kiểm thử disconnect/reconnect ở src/services/notification.service.ts và test/uc02-notifications.e2e-spec.ts. Chạy T013–T015 và mở rộng hồi quy UC-01 nếu tên sự kiện hoặc nhánh gọi đổi. [FR-004–FR-006, SC-003–SC-004]

**Checkpoint**: Đối chiếu toàn bộ ma trận bên nhận và không ghi lại khi lỗi hoặc rollback.

## Phase 6: User Story 4 - Push cho thiết bị hợp lệ (Priority: P2)

**Goal**: Gửi đúng bốn nhóm sự kiện bằng FCM cho iOS/Android đủ điều kiện, chống race khi đổi tài khoản và nhận kết quả lỗi.

**Independent Test**: Dùng adapter giả cho đăng ký lặp, legacy, token khác case, đổi user/version, lỗi vĩnh viễn/tạm thời và các loại sự kiện không push.

### Tests for User Story 4

- [X] T025 [P] [US4] Viết unit test adapter, allowlist, payload chung, race đổi tài khoản trước lúc gửi, mất cấu hình, lỗi provider và invalidation có điều kiện ở src/services/notification-push.service.spec.ts. [FR-007–FR-010, SC-005]
- [X] T026 [P] [US4] Thêm E2E đăng ký legacy/FCM, lỗi DTO và scope vào test/uc02-notifications.e2e-spec.ts. Thêm race hai tài khoản, disabled rồi hồi phục, token khác case, phản hồi muộn và khả năng yêu cầu đã được FCM nhận trước rebind đến thiết bị với payload chung vào test/uc02-notifications-live.e2e-spec.ts. [FR-007, FR-009, FR-010, SC-005]

### Implementation for User Story 4

- [X] T027 [US4] Thực hiện upsert nguyên tử, snapshot trả về, kiểm tra sau rebind và deactivation có điều kiện ở src/repositories/notification.repository.ts theo TBUserDeviceToken.id, TBUserDeviceToken.userId, TBUserDeviceToken.platform, TBUserDeviceToken.token, TBUserDeviceToken.provider, TBUserDeviceToken.registrationVersion và TBUserDeviceToken.deletedAt tại [data-model.md](data-model.md). [FR-007, FR-009, FR-010]
- [X] T028 [US4] Bổ sung provider và xác thực fcm đúng platform/role/scope trong src/dtos/notification.dto.ts, src/controllers/notification.controller.ts và src/services/notification.service.ts. Giữ 201 và response legacy. Response opt-in theo contracts/notifications-api.md. [FR-007, FR-010]
- [X] T029 [US4] Sau khi được duyệt thay package.json và package-lock.json, cài Firebase Admin và viết adapter/listener ở src/services/notification-push.service.ts, src/modules/notification.module.ts. Dùng credentials môi trường, hỗ trợ chạy test khi không bật gửi thật, ghi log an toàn, match loại sự kiện/bên nhận trong ma trận. Phân biệt mã token vĩnh viễn và lỗi tạm thời. [FR-008–FR-010]
- [X] T030 [US4] Nối push sau commit cho bốn nhóm đã chốt, vẫn hoạt động độc lập với SSE/SMTP tại src/services/notification.service.ts và src/services/notification-push.service.ts. Chạy T025/T026 cho cả hai platform bằng adapter giả và đối chiếu hợp đồng mobile dự kiến. [FR-007–FR-010, SC-005]

**Checkpoint**: Backend xác minh Android/iOS bằng mock và MySQL. Thiết bị thật được nghiệm thu sau cập nhật mobile.

## Phase 7: Polish & Cross-Cutting Concerns

- [X] T031 Hoàn tất OpenAPI và chạy hồi quy qua test/uc01-account.e2e-spec.ts, test/uc02-notifications.e2e-spec.ts, test/uc02-notifications-live.e2e-spec.ts theo specs/002-uc02-notification-management/quickstart.md. Ghi build, lint toàn repo và lint tệp sửa riêng, thời gian REST/SSE và phạm vi môi trường. Không đóng backend nếu build hoặc lint toàn repo chưa đạt. [FR-001–FR-010, SC-001–SC-005]
- [X] T032 Cập nhật docs/usecase-audit.md, docs/gap-analysis.md và docs/task.md sau khi có bằng chứng cuối cùng. Ghi riêng live MySQL, FCM mô phỏng và nghiệm thu thiết bị thật còn phụ thuộc mobile; giữ test files đã được duyệt. [SC-001–SC-005]

## Dependencies & Execution Order

### Phase Dependencies

Gate 2 → Setup → Foundational → US1 → US2 → US3 → US4 → Polish. US2 dùng schema chung và kiểm thử độc lập bằng fixture. US3 định nghĩa việc phát sự kiện đã commit mà US4 tiêu thụ.

### User Story Dependencies

- **US1 (P1)**: cần T003/T005.
- **US2 (P1)**: cần T003/T005 và hợp đồng count từ US1 để kiểm thử tích hợp.
- **US3 (P2)**: dùng lịch sử US1 và schema dedupe, có thể kiểm thử SSE độc lập với FCM.
- **US4 (P2)**: cần schema thiết bị, ma trận và sự kiện sau commit US3.

### Within Each User Story

Triển khai sau kiểm thử mô tả hành vi lỗi. Không chạy hai task ghi cùng tệp đồng thời. Với T019, T020, T022 và T023, xử lý phạm vi ảnh hưởng và phê duyệt bổ sung nếu quy tắc flow yêu cầu trước bước sửa.

### Parallel Opportunities

T003/T004 sửa entity riêng. T006/T007, T010/T011, T014/T015 và T025/T026 có thể viết test song song trong các file độc lập sau điều kiện tiên quyết. T013 làm trước T014/T015 để thiết lập phân quyền. Mọi task chạm module dùng chung đi tuần tự theo thứ tự tác vụ.

## Parallel Example: User Story 1

T006 tạo unit test repository trong src, T007 tạo contract case trong test. Cả hai kiểm chứng count, nhưng ở mức truy vấn và HTTP riêng.

## Implementation Strategy

### MVP First

US1 là lát cắt đọc danh sách riêng tư dùng được với client cũ. Nghiệm thu US1 trước khi sang cập nhật trạng thái đọc.

### Incremental Delivery

Tích hợp US2 sau schema chung, sau đó US3 để lưu lịch sử và gửi trực tiếp. US4 tiêu thụ các sự kiện đã chốt. Kết thúc bằng chạy kiểm thử toàn feature, converge và review độc lập.

### Parallel Team Strategy

Các cặp [P] có thể giao riêng trong từng phase sau khi được duyệt. Tích hợp provider và luồng thanh toán đi tuần tự để giữ rõ tác động và khả năng hồi quy.

## Notes

- Chạy build và lint, báo riêng lỗi baseline. Không tự sửa protected config ngoài phạm vi duyệt.
- Ở Gate 2, checklist security-api.md thuộc người duyệt. Tasks đánh dấu khi có kết quả kiểm chứng thực tế.
- Không triển khai client hoặc chạy migration trên DB ứng dụng từ worktree này.


## Phase 8: Convergence

- [X] T033 CRITICAL Xin duyệt phạm vi bảo trì lint, xử lý cấu hình ESLint cho test và lỗi nguồn tồn tại để lint toàn repo đạt theo Constitution V (partial).
- [X] T034 HIGH Kiểm thử tranh chấp booking/payment qua luồng nghiệp vụ đầy đủ trên MySQL và bổ sung kiểm thử hết hạn phiên SSE, per FR-004/FR-005 và SC-003/SC-004 (partial).
