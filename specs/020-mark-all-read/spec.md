# Feature Specification: Đánh dấu tất cả thông báo là đã đọc

**Feature Branch**: `020-mark-all-read`

**Created**: 2026-12-24

**Status**: Draft

**Input**: User description: "tôi muốn có thêm phần Đánh dấu tất cả là đã đọc ở cả 3 phân hệ"

## User Scenarios & Testing *(mandatory)*

"Phía đặt phòng" là app và web; "phía quản lý" là CMS. Mỗi thông báo thuộc một phía, hoặc là thông báo chung của cả hai (xem [019](../019-notification-audience/spec.md)).

### User Story 1 - Đọc hết trong một lần (Priority: P1)

Người dùng có nhiều thông báo chưa đọc muốn xóa hết dấu chưa đọc bằng một thao tác, thay vì bấm từng cái.

**Why this priority**: Đây là toàn bộ yêu cầu.

**Independent Test**: Một tài khoản có thông báo chưa đọc, thực hiện thao tác một lần, rồi đọc lại danh sách và số chưa đọc.

**Acceptance Scenarios**:

1. **Given** có nhiều thông báo chưa đọc, **When** đánh dấu tất cả, **Then** mọi thông báo đều là đã đọc và số chưa đọc bằng 0.
2. **Given** có hơn 100 thông báo chưa đọc, gồm cả thông báo cũ chưa được tải lên màn hình, **When** đánh dấu tất cả, **Then** những thông báo đó cũng thành đã đọc.
3. **Given** không còn thông báo chưa đọc, **When** đánh dấu tất cả, **Then** thao tác thành công và không thay đổi gì.
4. **Given** đã đánh dấu tất cả, **When** có thông báo mới, **Then** thông báo đó vẫn là chưa đọc.

---

### User Story 2 - Không ảnh hưởng phía khác và người khác (Priority: P1)

Chủ cơ sở vừa đặt phòng trên web vừa quản lý trên CMS. Đánh dấu tất cả ở web không được làm mất dấu chưa đọc của việc cần xử lý trên CMS.

**Why this priority**: Nếu sai, Chủ cơ sở có thể bỏ sót việc mà không hề biết.

**Independent Test**: Một Chủ cơ sở có thông báo chưa đọc ở cả hai phía và một người khác cũng có thông báo chưa đọc; đánh dấu tất cả ở một phía rồi đọc cả ba danh sách.

**Acceptance Scenarios**:

1. **Given** Chủ cơ sở có thông báo chưa đọc ở cả hai phía, **When** đánh dấu tất cả ở phía đặt phòng, **Then** thông báo quản lý vẫn chưa đọc, và ngược lại.
2. **Given** có thông báo chung chưa đọc, **When** đánh dấu tất cả ở phía bất kỳ, **Then** nó là đã đọc ở cả hai phía.
3. **Given** người khác có thông báo chưa đọc, **When** đánh dấu tất cả, **Then** thông báo của họ không đổi.

### Edge Cases

- Chưa đăng nhập hoặc phiên hết hạn: bị từ chối, không đổi gì.
- Bấm nhiều lần liên tiếp: kết quả như bấm một lần.
- Thông báo đến trước khi hệ thống xử lý thao tác: tính là một phần của "tất cả", dù màn hình chưa kịp hiện.
- Thông báo đã xóa: không bị đụng tới.
- Phiên cũ không ghi rõ phía: coi là phía đặt phòng, như quy định hiện có.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Người dùng đã đăng nhập MUST đánh dấu được mọi thông báo chưa đọc của mình là đã đọc bằng một thao tác, kể cả thông báo chưa tải về.
- **FR-002**: Thao tác MUST chỉ áp dụng cho thông báo của phía đang đăng nhập và thông báo chung.
- **FR-003**: Người dùng và phía MUST lấy từ phiên đăng nhập đã xác thực, không lấy từ dữ liệu do ứng dụng gửi.
- **FR-004**: Thao tác MUST an toàn khi lặp lại, và MUST thành công khi không còn thông báo chưa đọc.
- **FR-005**: Hệ thống MUST trả về số thông báo vừa được đánh dấu.
- **FR-006**: Thao tác MUST NOT đổi nội dung, thứ tự hoặc thời gian tạo, và MUST NOT đụng tới thông báo đã đọc hoặc đã xóa.
- **FR-007**: Cách đánh dấu từng thông báo và dữ liệu trả về hiện có MUST giữ nguyên.

### Key Entities

- **Thông báo**: đã có người nhận, phía, trạng thái đã đọc. Không thêm thông tin mới.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Người dùng đưa số chưa đọc về 0 bằng đúng 1 thao tác, dù có bao nhiêu thông báo.
- **SC-002**: 0 thông báo của người khác hoặc của phía kia bị đổi.
- **SC-003**: Với 1.000 thông báo chưa đọc, thao tác xong trong dưới 1 giây trên máy phát triển.
- **SC-004**: Mọi kiểm thử có từ trước vẫn đạt mà không phải sửa.

## Assumptions

- Spec này chỉ gồm backend. Nút bấm ở CMS, web và app làm sau, mỗi repo một phần riêng, theo thứ tự đó.
- Không có thao tác hoàn tác và không hỏi lại trước khi làm, vì không mất nội dung thông báo.
- Thiết bị hoặc tab khác đang mở thấy thay đổi ở lần tải lại danh sách kế tiếp, giống khi đánh dấu từng cái.

## Decision log

| ID | Type | Content | Decision / Assumption | Status | Source | Impact |
|---|---|---|---|---|---|---|
| A-01 | GAP | Thông báo vừa đến, màn hình chưa hiện | Tính vào "tất cả"; vẫn còn trong danh sách, chỉ không có dấu chưa đọc | CONFIRMED | Người dùng duyệt Gate 2, 2026-12-24 | Edge Cases |
| A-02 | GAP | Web có ảnh hưởng số chưa đọc của CMS không | Không; chỉ thông báo chung dùng chung trạng thái | CONFIRMED | Người dùng duyệt Gate 2, 2026-12-24 | FR-002 |
| A-03 | GAP | Có hỏi lại hoặc cho hoàn tác không | Không | CONFIRMED | Người dùng duyệt Gate 2, 2026-12-24 | Assumptions |
