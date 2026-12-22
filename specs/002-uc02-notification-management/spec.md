# Feature Specification: Quản lý thông báo cá nhân (UC-02)

**Feature Branch**: 002-uc02-notification-management
**Created**: 2026-12-17
**Status**: Clarified
**Input**: Hoàn thiện UC-02.1–UC-02.4 ở be-datn theo phạm vi được duyệt tại Gate 0. Các ứng dụng khách triển khai sau khi có hợp đồng backend.

## Clarifications

### Session 2026-12-17

- Q: Phạm vi UC-02 cần FCM trên nền tảng nào? → A: Android và iOS. Backend chốt hợp đồng trước. Bản mobile bổ sung đăng ký mã FCM cho iOS trước khi nghiệm thu nhận thật.
- Q: Các sự kiện nào gửi push? → A: Thanh toán thành công, hết hạn giữ chỗ, hủy đơn và kết quả duyệt hồ sơ Chủ cơ sở. Các sự kiện còn lại xuất hiện trong danh sách và qua SSE.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Xem thông báo cá nhân và số chưa đọc (Priority: P1)

Người dùng xem được những thông báo thuộc tài khoản mình, thông báo mới nhất trước, kèm số mục chưa đọc chính xác.

**Why this priority**: Đây là cách đọc thông báo chung cho mọi nền tảng, kể cả khi mất kết nối thời gian thực hoặc thiết bị từ chối push.

**Independent Test**: Chuẩn bị hai tài khoản với thông báo cũ và mới ở cả hai trạng thái đọc. Lấy danh sách và đối chiếu thứ tự, loại thông báo, quyền sở hữu và bộ đếm của từng tài khoản.

**Acceptance Scenarios**:

1. **Given** tài khoản có thông báo đã đọc và chưa đọc, **When** người dùng yêu cầu danh sách kèm bộ đếm, **Then** chỉ nhận thông báo của mình theo thứ tự mới nhất và tổng số chưa đọc chính xác. Mỗi mục có thời gian, loại, tiêu đề, nội dung và trạng thái đọc.
2. **Given** tài khoản chưa có thông báo, **When** người dùng yêu cầu danh sách kèm bộ đếm, **Then** kết quả là danh sách rỗng với số chưa đọc bằng 0.
3. **Given** dữ liệu có từ trước UC-02 và client dùng yêu cầu hiện hành, **When** lấy danh sách, **Then** dữ liệu cũ vẫn đọc được và cấu trúc danh sách hiện hành vẫn tương thích.
4. **Given** phiên thiếu hoặc không còn hợp lệ, **When** yêu cầu danh sách, **Then** hệ thống từ chối truy cập.

---

### User Story 2 - Đánh dấu thông báo đã đọc (Priority: P1)

Người dùng mở hoặc đánh dấu một thông báo của mình và thấy số chưa đọc giảm đúng.

**Why this priority**: Trạng thái đọc phải nhất quán giữa các lần tải danh sách và trên nhiều thiết bị.

**Independent Test**: Đánh dấu cùng một mục hai lần, sau đó thử cập nhật mục không tồn tại và mục của tài khoản khác.

**Acceptance Scenarios**:

1. **Given** mục chưa đọc của tài khoản, **When** tài khoản đánh dấu mục đã đọc, **Then** mục được lưu là đã đọc và lần lấy danh sách sau hiển thị số chưa đọc giảm đúng một.
2. **Given** mục đã đọc, **When** tài khoản lặp lại thao tác, **Then** mục vẫn ở trạng thái đã đọc và số chưa đọc giữ nguyên.
3. **Given** mục không tồn tại hoặc thuộc người khác, **When** tài khoản cố đánh dấu, **Then** hệ thống từ chối tương ứng với mã 404 hoặc 403 và giữ nguyên dữ liệu.

---

### User Story 3 - Nhận thông báo thời gian thực trên Web và CMS (Priority: P2)

Người dùng đăng nhập hợp lệ nhận được thông báo mới ngay trong phiên đang mở. Sau gián đoạn, người dùng có thể lấy lại các thông báo đã phát sinh.

**Why this priority**: Trạng thái đặt phòng, thanh toán và các quyết định nghiệp vụ cần đến đúng tài khoản, kể cả khi trình duyệt tạm mất mạng.

**Independent Test**: Mở các phiên của hai tài khoản, thực hiện một chuyển trạng thái nghiệp vụ hợp lệ rồi đối chiếu thông báo trực tiếp và lịch sử. Sau đó thu hồi một phiên và thử kết nối lại.

**Acceptance Scenarios**:

1. **Given** phiên hợp lệ thuộc đúng tài khoản và phạm vi sử dụng, **When** nghiệp vụ trong phạm vi hoàn tất thành công, **Then** thông báo được lưu và phiên của đúng người nhận thấy mục mới. Phiên tài khoản khác không nhận mục đó.
2. **Given** phiên hết hạn, bị thu hồi hoặc không khớp tài khoản hoặc phạm vi được phép, **When** kết nối, **Then** hệ thống từ chối. **Given** luồng đang mở, **When** thu hồi phiên, **Then** luồng tương ứng kết thúc.
3. **Given** mạng ngắt lúc có thông báo mới, **When** người dùng kết nối và tải lại danh sách, **Then** mục đã phát sinh và số chưa đọc được khôi phục.
4. **Given** nghiệp vụ bị hủy bỏ trước khi hoàn tất hoặc cùng một chuyển trạng thái được xử lý lại, **When** xem lịch sử, **Then** giao dịch bị hủy không tạo thông báo thành công và việc xử lý lặp không tạo bản ghi trùng cho cùng người nhận.

---

### User Story 4 - Nhận thông báo đẩy trên thiết bị đã đăng ký (Priority: P2)

Người dùng mobile đăng ký thiết bị dưới tài khoản đã đăng nhập và nhận push cho các sự kiện đã được duyệt.

**Why this priority**: Người dùng cần được báo khi không mở ứng dụng. Lịch sử trong ứng dụng vẫn phục vụ họ khi thiết bị không nhận push.

**Independent Test**: Đăng ký lại cùng mã thiết bị, mô phỏng phát sinh một sự kiện được phép, một mã bị nhà cung cấp xác nhận hết hiệu lực và một lần lỗi tạm thời. Đối chiếu người nhận, trạng thái mã và lịch sử.

**Acceptance Scenarios**:

1. **Given** mã thiết bị hợp lệ, **When** tài khoản đăng ký hoặc đăng ký lại, **Then** chỉ có một liên kết đang hoạt động với tài khoản hiện tại.
2. **Given** thiết bị của đúng người nhận đã đăng ký và sự kiện thuộc danh sách push, **When** nghiệp vụ hoàn tất, **Then** hệ thống yêu cầu gửi push đến thiết bị đủ điều kiện. Hệ thống không khởi tạo yêu cầu gửi mới khi đã phát hiện thiết bị thuộc tài khoản khác. Push đã được nhà cung cấp chấp nhận trước lúc đổi tài khoản có thể đến muộn và chỉ mang nội dung chung.
3. **Given** nhà cung cấp xác nhận mã không còn hợp lệ, **When** xử lý kết quả gửi, **Then** mã bị vô hiệu hóa và được bỏ qua cho lần gửi tiếp theo. Lỗi tạm thời không tự vô hiệu hóa mã.
4. **Given** người dùng không cấp quyền push hoặc nhà cung cấp gặp sự cố, **When** mở danh sách, **Then** thông báo đã lưu và số chưa đọc vẫn truy cập được.

### Edge Cases

- Hai thông báo có cùng thời gian phải được trả theo thứ tự xác định để các lần tải lại nhất quán.
- Yêu cầu đánh dấu đồng thời hoặc gửi lại sau timeout không làm bộ đếm âm hay giảm nhiều lần.
- Phiên Web Portal và Web CMS tuân theo phạm vi xác thực đã áp dụng ở UC-01. Thu hồi một phiên không ngắt các phiên hợp lệ khác của cùng người dùng nếu không có thao tác thu hồi toàn tài khoản.
- Một thiết bị đổi tài khoản chỉ còn gắn với chủ sở hữu hiện hành. Kiểm tra lại chủ sở hữu và phiên bản đăng ký ngay trước khi yêu cầu gửi. Kết quả gửi muộn cho liên kết cũ không được vô hiệu hóa quyền nhận của liên kết mới. Mở thông báo phải kiểm tra quyền của phiên đang đăng nhập.
- Nếu dữ liệu cũ chưa có loại sự kiện thì vẫn hiển thị với loại chung thay vì suy đoán từ nội dung.
- Lỗi ở một kênh gửi không làm mất bản ghi thông báo, hoàn tác nghiệp vụ đã thành công hoặc chặn truy cập qua kênh còn hoạt động.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Hệ thống MUST trả thông báo cá nhân cho phiên hợp lệ, cô lập theo tài khoản và sắp xếp mới nhất trước. Dữ liệu gồm định danh, thời gian, loại, tiêu đề, nội dung và trạng thái đọc.
- **FR-002**: Hệ thống MUST hỗ trợ lấy danh sách kèm tổng số chưa đọc, kể cả kết quả rỗng, đồng thời tương thích với các ứng dụng đang dùng danh sách hiện hành.
- **FR-003**: Hệ thống MUST cho phép chủ sở hữu đánh dấu thông báo đã đọc. Mục không tồn tại trả 404, mục của tài khoản khác trả 403 và yêu cầu lặp cho cùng mục giữ nguyên kết quả.
- **FR-004**: Hệ thống MUST xác thực phiên nhận thông báo trực tiếp và đối chiếu tài khoản cùng phạm vi được phép. Phiên không hợp lệ bị từ chối, phiên bị thu hồi bị đóng và dữ liệu thuộc mỗi tài khoản chỉ đến tài khoản đó.
- **FR-005**: Hệ thống MUST lưu thông báo trước khi thông báo trực tiếp cho người nhận để cho phép đồng bộ lại qua danh sách. Không ghi thông báo thành công khi nghiệp vụ thất bại. Việc xử lý lặp cùng một chuyển trạng thái không tạo thông báo trùng cho cùng người nhận.
- **FR-006**: Hệ thống MUST tạo thông báo cho luồng đã có gồm tạo đặt phòng, thanh toán thành công, hết hạn giữ chỗ, hủy đơn, phản hồi đầu tiên của một đánh giá, tiếp nhận và quyết định hồ sơ Chủ cơ sở. Tạo yêu cầu hoàn tiền, nếu phát sinh trong luồng hủy đã có, được phản ánh trong thông báo hủy. Hệ thống MUST duy trì email xác nhận thanh toán và gửi sau khi giao dịch thành công.
- **FR-007**: Hệ thống MUST liên kết mã nhận push theo tài khoản được xác thực, cho phép đăng ký lại mà không nhân bản liên kết và tránh gửi tiếp cho liên kết thuộc tài khoản cũ. Android và iOS đều gửi mã đăng ký nhận tin từ FCM. Kiểm thử nhận thật trên cả hai nền tảng sau khi mobile đáp ứng hợp đồng.
- **FR-008**: Hệ thống MUST gửi push đến thiết bị đủ điều kiện của đúng người nhận đối với thanh toán thành công, hết hạn giữ chỗ, hủy đơn và kết quả duyệt hồ sơ Chủ cơ sở (chấp thuận hoặc từ chối). Các sự kiện còn lại thuộc FR-006 xuất hiện trong danh sách và qua SSE.
- **FR-009**: Hệ thống MUST vô hiệu hóa mã khi có kết quả xác nhận mã không hợp lệ, bỏ qua mã đã vô hiệu hóa và giữ lịch sử thông báo khi push thất bại. Lỗi tạm thời không làm mất đăng ký thiết bị.
- **FR-010**: Hệ thống MUST bảo toàn dữ liệu thông báo đã có và tránh đưa token hoặc dữ liệu thanh toán nhạy cảm vào nội dung thông báo, kết quả gửi và nhật ký.

### Key Entities *(include if feature involves data)*

- **Thông báo cá nhân**: Mục lịch sử thuộc một tài khoản, gồm loại, nội dung, thời gian và trạng thái đọc.
- **Đăng ký thiết bị**: Liên kết của mã nhận push với một tài khoản, nền tảng và trạng thái hoạt động.
- **Sự kiện nghiệp vụ**: Một chuyển trạng thái thành công, có định danh ổn định và người nhận đúng vai trò.
- **Phiên nhận thông báo trực tiếp**: Liên kết từ phiên hợp lệ tới tài khoản, có thể bị ngắt khi phiên bị thu hồi.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100% ca kiểm thử dữ liệu riêng tư, danh sách rỗng, thứ tự, bộ đếm và dữ liệu cũ cho kết quả dự kiến ở hai tài khoản độc lập.
- **SC-002**: Lặp thao tác đánh dấu cùng một mục ít nhất hai lần chỉ làm số chưa đọc giảm một. Mọi yêu cầu chéo tài khoản trong bộ kiểm thử đều bị từ chối.
- **SC-003**: Bộ kiểm thử xác nhận sự kiện đã lưu đến đúng phiên, có thể đọc lại sau mất kết nối và phiên bị thu hồi không nhận thông báo mới. Mục tiêu đồng bộ thời gian thực dưới 1 giây trong môi trường nghiệm thu theo NFR-02.
- **SC-004**: Mỗi sự kiện và người nhận trong ma trận nghiệm thu có đúng một bản ghi thông báo khi nguồn gửi lại sự kiện. Nghiệp vụ bị hoàn tác có 0 thông báo thành công.
- **SC-005**: 100% ca đăng ký lại, đổi tài khoản, mã hết hiệu lực và lỗi push tạm thời có kết quả như kỳ vọng. Kịch bản nhận thật chạy trên Android và iOS sau khi ứng dụng mobile đăng ký bằng mã FCM và môi trường có thiết bị, cấu hình kiểm thử phù hợp.

## Assumptions

- Hợp đồng danh sách cũ giữ kiểu mảng khi client không yêu cầu số chưa đọc. Client có thể chủ động yêu cầu danh sách kèm bộ đếm theo quyết định đã duyệt tại Gate 0.
- Giữ các cơ chế thu hồi và phạm vi phiên của UC-01. Trình duyệt đồng bộ lại bằng việc lấy danh sách sau khi nối lại.
- Phạm vi backend bổ sung thông báo cho các nghiệp vụ đang có. Hết hạn giữ chỗ lấy mốc từ nghiệp vụ hiện hành. Chênh lệch 17 phút trong scheduler hiện tại với 10 phút trong SRS thuộc phần rà lại thời hạn giữ chỗ của UC-04. Phát hành vé QR, nghiệp vụ nhận/trả phòng và xác nhận giải ngân hoàn tiền thuộc UC-05 và UC-10.4.
- Cấu hình gửi thật và nghiệm thu trên thiết bị phụ thuộc môi trường kiểm thử. Nghiệm thu nhận thật trên cả Android và iOS ở đợt tích hợp mobile sau khi backend có hợp đồng. Kết quả backend phải báo riêng kiểm thử mô phỏng và nhận thật. Cấu hình thử nghiệm phải dùng credentials được cấp riêng qua cơ chế bí mật của môi trường.
- Nguồn yêu cầu gồm SRS Tuần 4 §4.2, NFR-02, thiết kế Tuần 5 §4.2 và bảng API, cùng [audit UC-02](../../docs/usecase-audit.md#uc-02-quản-lý-thông-báo) và [BE-18](../../docs/gap-analysis.md) của backend.

## Decision log

| ID | Type | Content | Decision / Assumption | Status | Source | Impact |
| --- | --- | --- | --- | --- | --- | --- |
| C-01 | CONFLICT | SRS cần tổng chưa đọc, contract hiện hành trả mảng | Client có thể chủ động yêu cầu danh sách kèm bộ đếm, client hiện hành tiếp tục dùng mảng | CONFIRMED | Gate 0, SRS UC-02.1, audit BE-18 | FR-002, SC-001 |
| C-02 | CONFLICT | Audit UC-02.3 có phần xác thực cũ hơn UC-01 | Giữ cơ chế xác thực và thu hồi phiên đã có, bổ sung kiểm thử UC-02 | RESOLVED | BE-09, hợp đồng UC-01, mã backend | FR-004, SC-003 |
| C-03 | CONFLICT | SRS dẫn nghiệp vụ nhận/trả phòng và xác nhận hoàn tiền | UC-02 kết nối nghiệp vụ đang có. Các chuyển trạng thái chưa có được bổ sung ở UC-05 và UC-10.4 | CONFIRMED | Gate 0, audit UC-05 và UC-10.4 | FR-006 |
| Q-01 | CONFLICT | Token native iOS hiện tại là APNs, còn SRS nêu gửi qua FCM | Dùng FCM cho Android và iOS. App iOS đăng ký mã FCM ở giai đoạn mobile sau khi có hợp đồng backend | RESOLVED | UC-02.4, mobile pushNotificationService.ts, tài liệu Expo và Firebase, người dùng chọn A ngày 2026-12-17 | FR-007, SC-005 |
| Q-02 | PENDING Q&A | SRS mô tả push cho sự kiện quan trọng | Push cho thanh toán thành công, hết hạn giữ chỗ, hủy đơn và kết quả duyệt hồ sơ. Các sự kiện còn lại qua danh sách và SSE | RESOLVED | SRS UC-02.4, Gate 0, người dùng chọn A ngày 2026-12-17 | FR-008, SC-005 |
