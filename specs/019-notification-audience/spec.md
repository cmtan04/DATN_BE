# Feature Specification: Tách thông báo quản lý khỏi app và web

**Feature Branch**: `019-notification-audience`

**Created**: 2026-12-24

**Status**: Draft

**Input**: User description: "Ẩn khỏi app và web": app và web chỉ dành cho người đặt phòng, kể cả Chủ cơ sở khi tự đặt; thông báo quản lý chỉ xem ở CMS

## Clarifications

### Session 2026-12-24

- Q: Chủ cơ sở dùng app và web với vai trò gì? → A: Người đặt phòng. Việc quản lý cơ sở làm ở CMS; Quản trị viên chỉ dùng CMS.
- Q: Thông báo quản lý cơ sở có hiện trên app và web không? → A: Không, ẩn khỏi cả hai.
- Q: Có chấp nhận việc Chủ cơ sở không còn được đẩy thông báo đơn mới về điện thoại không? → A: Có, đã được nêu trước khi chọn ẩn.

## User Scenarios & Testing *(mandatory)*

Trong tài liệu này, "phía đặt phòng" là app và web; "phía quản lý" là CMS. Mỗi thông báo thuộc một phía hoặc cả hai.

### User Story 1 - App và web chỉ có thông báo của người đặt phòng (Priority: P1)

Chủ cơ sở tự đặt phòng ở nơi khác bằng app hoặc web và chỉ thấy thông báo về đơn mình đặt, không thấy đơn của khách ở cơ sở mình.

**Why this priority**: Đây là yêu cầu chính. Hiện hai loại lẫn nhau, và bấm vào thông báo quản lý trên app dẫn tới màn không có đơn đó.

**Independent Test**: Một Chủ cơ sở có cả đơn tự đặt và đơn của khách; đăng nhập phía đặt phòng rồi đọc danh sách, số chưa đọc và luồng trực tiếp.

**Acceptance Scenarios**:

1. **Given** Chủ cơ sở có thông báo ở cả hai phía, **When** mở danh sách ở app hoặc web, **Then** chỉ có thông báo phía đặt phòng và thông báo chung.
2. **Given** trường hợp trên, **When** xem số chưa đọc, **Then** số đó chỉ đếm thông báo hiện được ở phía đặt phòng.
3. **Given** app hoặc web đang mở, **When** khách trả cọc cho cơ sở của họ, **Then** không có thông báo mới hiện ra.
4. **Given** một khách thường, **When** đơn của họ đổi trạng thái, **Then** họ nhận thông báo như trước.
5. **Given** có hơn 100 thông báo ở mỗi phía, **When** xem từng trang, **Then** mỗi trang chỉ có thông báo của phía đang dùng, không thiếu và không trống giữa chừng.

---

### User Story 2 - CMS chỉ có thông báo quản lý (Priority: P1)

Chủ cơ sở và Quản trị viên dùng CMS chỉ thấy việc cần quản lý.

**Why this priority**: Nếu CMS vẫn hiện đơn tự đặt, cùng một loại thông báo mang hai nghĩa và không thể mở đúng trang.

**Independent Test**: Cùng tài khoản ở US1, đăng nhập CMS rồi đọc danh sách, số chưa đọc và luồng trực tiếp.

**Acceptance Scenarios**:

1. **Given** Chủ cơ sở có thông báo ở cả hai phía, **When** mở danh sách ở CMS, **Then** chỉ có thông báo quản lý và thông báo chung.
2. **Given** Quản trị viên, **When** có việc cần xử lý, **Then** họ nhận đủ thông báo như trước.
3. **Given** trạng thái tài khoản Chủ cơ sở thay đổi, **When** mở phía nào, **Then** cũng thấy thông báo đó; đọc ở một phía thì phía kia cũng là đã đọc.

---

### User Story 3 - Điện thoại không nhận thông báo quản lý (Priority: P2)

**Why this priority**: Nếu vẫn đẩy, người dùng bấm vào sẽ không tìm thấy thông báo trong app.

**Independent Test**: Chủ cơ sở có điện thoại đã đăng ký; tạo thông báo ở từng phía và xem thông báo nào được đẩy.

**Acceptance Scenarios**:

1. **Given** Chủ cơ sở có điện thoại đã đăng ký, **When** có thông báo quản lý bất kỳ, **Then** không có gì được đẩy.
2. **Given** cùng người đó, **When** đơn họ tự đặt được thanh toán, **Then** thông báo được đẩy như trước.

---

### User Story 4 - Thông báo cũ cũng được tách (Priority: P2)

**Why this priority**: Nếu không, danh sách hiện tại vẫn lẫn thông báo quản lý trong thời gian dài.

**Independent Test**: Có sẵn thông báo cũ của mọi loại, chạy nâng cấp dữ liệu, rồi đọc ở từng phía.

**Acceptance Scenarios**:

1. **Given** thông báo cũ xác định được phía, **When** nâng cấp, **Then** nó chỉ hiện ở đúng phía.
2. **Given** thông báo cũ không xác định được phía, **When** nâng cấp, **Then** nó vẫn hiện ở cả hai phía như trước.
3. **Given** bất kỳ thông báo cũ nào, **When** nâng cấp hoặc hoàn tác nâng cấp, **Then** nội dung và trạng thái đã đọc giữ nguyên, không mất thông báo nào.

### Edge Cases

- Đánh dấu đã đọc một thông báo của phía kia: báo không tìm thấy và không đổi gì.
- Thông báo của người khác: vẫn bị từ chối như trước.
- Phiên đăng nhập cũ không ghi rõ phía: coi là phía đặt phòng, như quy định hiện có.
- Chủ cơ sở bị chuyển về khách thường: thông báo quản lý được giữ nhưng không hiện ở phía đặt phòng.
- Đơn của một thông báo cũ không còn: không đoán, giữ hiện ở cả hai phía, trừ khi thông tin lưu trong chính thông báo đã đủ xác định theo luật nâng cấp.
- Thông báo do phiên bản cũ ghi trong lúc phát hành: hiện ở cả hai phía.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Mỗi thông báo MUST thuộc phía đặt phòng, phía quản lý, hoặc cả hai.
- **FR-002**: Mọi thông báo mới MUST được xếp phía theo bảng "Xếp phía".
- **FR-003**: Danh sách, phân trang và số chưa đọc MUST chỉ tính thông báo của phía đang đăng nhập và thông báo chung.
- **FR-004**: Luồng trực tiếp MUST chỉ gửi thông báo của phía đang đăng nhập và thông báo chung.
- **FR-005**: Phía MUST lấy từ phiên đăng nhập đã xác thực, không lấy từ tham số do ứng dụng gửi.
- **FR-006**: Đánh dấu đã đọc thông báo của phía kia MUST trả lỗi không tìm thấy và MUST NOT thay đổi dữ liệu.
- **FR-007**: Thông báo quản lý MUST NOT được đẩy về điện thoại. Thông báo phía đặt phòng MUST được đẩy theo danh sách loại hiện có.
- **FR-008**: Thông báo cũ MUST được xếp phía theo bảng "Xếp phía" khi xác định được, và giữ ở cả hai phía khi không.
- **FR-009**: Nâng cấp dữ liệu MUST chạy lại được, hoàn tác được, và MUST NOT đổi nội dung, trạng thái đã đọc hoặc thời gian của thông báo.
- **FR-010**: Người nhận, nội dung, email và cơ chế chống trùng MUST NOT thay đổi. Các trường đã có MUST giữ nguyên tên và ý nghĩa.

### Xếp phía

| Phía | Thông báo |
|---|---|
| Đặt phòng | Đơn của chính người nhận: tạo, thanh toán, hết hạn giữ chỗ, hủy, nhận phòng, hoàn tất, không đến, kết luận không đến; kết quả hoàn tiền; cần tài khoản hoàn tiền; câu hỏi được trả lời; đánh giá có phản hồi; kết quả hồ sơ Chủ cơ sở |
| Quản lý (Chủ cơ sở) | Đơn của khách: trả cọc, hủy, thay đổi lịch cơ sở, kết luận không đến; câu hỏi mới; đánh giá mới; chi trả; đổi tài khoản nhận tiền; khóa, mở khóa địa điểm; từ chối mở khóa |
| Quản lý (Quản trị viên) | Mọi thông báo việc cần xử lý: hồ sơ mới, yêu cầu hoàn tiền, đối soát thanh toán, cảnh báo chuyển tiền, tranh chấp không đến, báo cáo đánh giá, yêu cầu mở khóa, Chủ cơ sở đổi tài khoản |
| Cả hai | Thay đổi trạng thái tài khoản |

### Key Entities

- **Thông báo**: thêm phía hiển thị; để trống nghĩa là cả hai.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 0 thông báo quản lý xuất hiện ở app, web hoặc điện thoại; 0 thông báo phía đặt phòng xuất hiện ở CMS, trừ thông báo cũ không xác định được.
- **SC-002**: 100% dòng của bảng "Xếp phía" có kiểm thử cho phía được thấy và phía không được thấy.
- **SC-003**: Số thông báo trước và sau nâng cấp bằng nhau; 100% giữ nguyên nội dung và trạng thái đã đọc.
- **SC-004**: Kiểm thử có từ trước vẫn đạt; chỉ sửa ca khẳng định hành vi mà tính năng này thay.

## Assumptions

- Chỉ sửa backend. App, web và CMS không cần đổi để ẩn thông báo.
- Điều hướng còn thiếu khi bấm thông báo ở web, CMS và app nằm ngoài phạm vi, làm sau ở từng repo.
- Chủ cơ sở không đặt được phòng ở cơ sở của mình, nên một thông báo không thuộc cả hai vai trò cùng lúc.
- Nâng cấp dữ liệu chạy trước khi phát hành phiên bản mới.

## Decision log

| ID | Type | Content | Decision / Assumption | Status | Source | Impact |
|---|---|---|---|---|---|---|
| Q-01 | CONFLICT | App và web nhận cả thông báo quản lý | Ẩn; chấp nhận mất đẩy đơn mới về điện thoại | RESOLVED | Người dùng, 2026-12-24 | FR-003, FR-004, FR-007 |
| A-01 | GAP | CMS có hiện đơn tự đặt của Chủ cơ sở không | Không, để hai phía tách hẳn | ASSUMED | Đã nêu trước khi người dùng duyệt lộ trình; chờ xác nhận ở Gate 2 | US2 |
| A-02 | GAP | Cảnh báo đổi tài khoản nhận tiền không còn được đẩy về điện thoại | Chỉ ở CMS; email cảnh báo vẫn gửi như cũ | ASSUMED | Đã nêu trước khi người dùng duyệt lộ trình; chờ xác nhận ở Gate 2 | FR-007 |
| C-01 | CONFLICT | 016 quy định đẩy và cách che nội dung cho chi trả và đổi tài khoản nhận tiền | Không còn đẩy hai loại này, nên quy định che (016 FR-002) hết tác dụng và quy định giữ nguyên danh sách loại được đẩy (016 FR-010) được thay | CONFIRMED | Hệ quả của Q-01 và A-02 | FR-007 |
| C-02 | CONFLICT | 018 đẩy thông báo từ chối mở khóa địa điểm | Không còn đẩy, vì là thông báo quản lý; cập nhật hợp đồng 018 | CONFIRMED | Hệ quả của Q-01 | FR-007 |
