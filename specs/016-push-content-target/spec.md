# Feature Specification: Thông báo đẩy có nội dung thật và mở đúng màn

**Feature Branch**: `016-push-content-target`

**Created**: 2026-12-23

**Status**: Draft

**Input**: User description: "config để thông báo đẩy hiển thị rõ ràng hơn, và khi ấn vào sẽ chuyển đến đúng màn", theo thiết kế đã duyệt ngày 2026-12-23

## Clarifications

### Session 2026-12-23

- Q: Thông báo đẩy hiện gì? → A: Tiêu đề và nội dung thật của thông báo, kể cả khi hiện trên màn hình khóa. Thay cho câu chung "Bạn có thông báo mới.".
- Q: Đích điều hướng lấy từ đâu? → A: Lưu mã đơn và mã địa điểm cùng thông báo, trả về cả trong thông báo đẩy lẫn danh sách thông báo.
- Q: Thông báo của Chủ cơ sở về đơn của khách mở gì? → A: Danh sách thông báo; không kèm mã đơn, vì ứng dụng di động chỉ xem được đơn của chính người dùng.
- Q: iOS có trong phạm vi không? → A: Không, chỉ Android.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Đọc được chuyện gì xảy ra ngay trên thông báo (Priority: P1)

Người dùng nhận thông báo đẩy và biết ngay có chuyện gì với đơn nào, không phải mở ứng dụng.

**Why this priority**: Đây là yêu cầu chính. Câu chung chung khiến người dùng không biết có cần mở không.

**Independent Test**: Tạo một thông báo thuộc loại được đẩy, so nội dung gửi đi với nội dung lưu trong hệ thống.

**Acceptance Scenarios**:

1. **Given** khách có thiết bị đã đăng ký, **When** thanh toán thành công, **Then** thông báo đẩy có tiêu đề và nội dung trùng với thông báo trong ứng dụng.
2. **Given** thông báo về tài khoản nhận tiền hoặc tiền chuyển cho Chủ cơ sở, **When** được đẩy, **Then** chỉ có tiêu đề thật; nội dung mời mở ứng dụng, không có ngân hàng, số tài khoản, số tiền hoặc mã giao dịch.
3. **Given** nội dung dài hơn 500 ký tự, **When** được đẩy, **Then** nội dung bị cắt còn 500 ký tự và thông báo vẫn được gửi; bản trong ứng dụng giữ nguyên.
4. **Given** thiết bị đang ngủ, **When** có thông báo đẩy, **Then** thông báo được gửi với mức ưu tiên cao.

---

### User Story 2 - Thông báo mang đủ dữ liệu để mở đúng màn (Priority: P1)

Thông báo cho khách về một đơn mang mã đơn đó. Thông báo câu hỏi được trả lời mang mã địa điểm. Dữ liệu này có ở thông báo đẩy, danh sách và luồng trực tiếp.

**Why this priority**: Thiếu dữ liệu này ứng dụng chỉ mở được danh sách chung.

**Independent Test**: Tạo từng loại thông báo rồi đọc lại danh sách và dữ liệu đẩy.

**Acceptance Scenarios**:

1. **Given** một đơn, **When** tạo, thanh toán, hết hạn giữ chỗ, hủy, nhận phòng, hoàn tất, hoàn tiền, cần tài khoản hoàn tiền, báo không đến hoặc kết luận không đến, **Then** thông báo của khách có mã của đúng đơn đó.
2. **Given** các sự kiện trên, **When** Chủ cơ sở hoặc Quản trị viên nhận thông báo, **Then** thông báo của họ không có mã đơn.
3. **Given** câu hỏi được trả lời, **When** người hỏi nhận thông báo, **Then** thông báo có mã địa điểm.
4. **Given** thông báo không gắn với đơn hay địa điểm, hoặc có từ trước tính năng này, **When** đọc, **Then** hai mã để trống và không có lỗi.

### Edge Cases

- Nội dung chứa ký tự nhiều byte ở chỗ cắt: không sinh ký tự hỏng.
- Địa điểm đã bị khóa hoặc xóa sau khi trả lời: thông báo vẫn mang mã; ứng dụng tự xử lý khi mở.
- Hoàn tiền của đơn không còn đọc được: thông báo vẫn được tạo, mã đơn để trống.
- Phiên bản ứng dụng cũ: vẫn nhận và mở thông báo được, vì các trường cũ giữ nguyên.
- Thiết bị đổi tài khoản trước lúc gửi: không gửi, như hiện nay.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Thông báo đẩy MUST dùng tiêu đề và nội dung của thông báo đã lưu.
- **FR-002**: Với loại tài khoản nhận tiền thay đổi và tiền chuyển cho Chủ cơ sở, nội dung đẩy MUST là "Mở ứng dụng để xem chi tiết.".
- **FR-003**: Nội dung đẩy MUST dài tối đa 500 ký tự; phần lưu MUST NOT bị cắt.
- **FR-004**: Thông báo đẩy trên Android MUST có ưu tiên cao và dùng kênh thông báo sẵn có của ứng dụng.
- **FR-005**: Mỗi thông báo MUST lưu được mã đơn và mã địa điểm, cả hai không bắt buộc.
- **FR-006**: Thông báo của khách về đơn của mình MUST có mã đơn, gồm mọi loại ở US2 kịch bản 1.
- **FR-007**: Thông báo của Chủ cơ sở và Quản trị viên MUST NOT có mã đơn trong trường điều hướng.
- **FR-008**: Thông báo câu hỏi được trả lời và thông báo đánh giá có phản hồi MUST có mã địa điểm.
- **FR-009**: Danh sách thông báo, luồng trực tiếp và phản hồi đánh dấu đã đọc MUST trả hai mã; thông báo đẩy MUST mang mã khi có và bỏ hẳn trường khi trống.
- **FR-010**: Danh sách loại được đẩy, người nhận, và chống gửi trùng MUST NOT thay đổi.
- **FR-011**: Nhật ký MUST NOT chứa tiêu đề, nội dung, mã đơn hoặc mã thiết bị.
- **FR-012**: Các trường đã có MUST giữ nguyên tên và ý nghĩa; thông báo cũ MUST NOT bị sửa.

### Key Entities

- **Thông báo**: thêm mã đơn và mã địa điểm, đều có thể trống.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100% loại được đẩy, trừ hai loại ở FR-002, có nội dung đẩy trùng nội dung lưu (tới 500 ký tự).
- **SC-002**: 100% thông báo của khách ở US2 kịch bản 1 có đúng mã đơn; 0 thông báo của Chủ cơ sở hoặc Quản trị viên có mã đơn.
- **SC-003**: Kiểm thử có từ trước vẫn đạt. Chỉ được sửa ca kiểm tra câu chung bị thay và dữ liệu giả cần thêm hai mã; không nới điều kiện nào khác.

## Assumptions

- Phạm vi chỉ gồm backend. Điều hướng và icon làm sau ở `mobile-app`.
- Không điền mã cho thông báo cũ.
- Quyền xem đơn vẫn được kiểm tra khi mở; mã trong thông báo không cấp quyền.
- Việc hiện nội dung trên màn hình khóa tuân theo cài đặt riêng tư của điện thoại.

## Decision log

| ID | Type | Content | Decision / Assumption | Status | Source | Impact |
|---|---|---|---|---|---|---|
| C-01 | CONFLICT | 002 quy định câu chung; yêu cầu mới cần nội dung thật | Theo yêu cầu mới; vẫn giữ 002 FR-010 (không lộ dữ liệu thanh toán nhạy cảm) | CONFIRMED | Người dùng duyệt 2026-12-23 | FR-001 |
| C-02 | GAP | Thông báo hoàn tiền và hủy đơn của khách có số tiền và lý do do quản trị viên nhập | Đẩy nguyên văn; người dùng đã được báo là số tiền và lý do có thể hiện trên màn hình khóa | CONFIRMED | Người dùng duyệt 2026-12-23 | FR-001 |
| A-01 | GAP | Hai loại thông báo có ngân hàng, số tài khoản đã che, số tiền, mã giao dịch | Chỉ đẩy tiêu đề, chi tiết xem trong ứng dụng | CONFIRMED | Người dùng duyệt Gate 2, 2026-12-23 | FR-002 |
| A-02 | GAP | Nội dung quá dài có thể bị dịch vụ đẩy từ chối | Cắt 500 ký tự khi đẩy | CONFIRMED | Người dùng duyệt Gate 2, 2026-12-23 | FR-003 |
