# Feature Specification: Hỏi đáp công khai với chủ phòng và mở số điện thoại sát ngày nhận phòng

**Feature Branch**: `015-host-qa`

**Created**: 2026-12-23

**Status**: Draft

**Input**: User description: "Triển khai luôn cái hỏi đáp chủ phòng", theo thiết kế đã thống nhất ngày 2026-12-23: hỏi đáp công khai thay cho chat, số điện thoại chỉ mở khi đã cọc và còn dưới 72 giờ tới giờ nhận phòng

## Clarifications

### Session 2026-12-23

- Q: Khách trao đổi với chủ phòng trước khi đặt bằng cách nào? → A: Hỏi đáp công khai trên trang địa điểm, không làm chat riêng.
- Q: Khi nào hai bên thấy số điện thoại của nhau? → A: Khi đã trả cọc và còn dưới 72 giờ tới giờ nhận phòng, và trong lúc lưu trú. Đơn hủy hoặc hoàn tất thì ẩn lại.
- Q: Email của khách thì sao? → A: Ẩn với Chủ cơ sở theo cùng quy tắc.
- Q: Chính sách hoàn tiền có đổi không? → A: Không.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Khách hỏi, chủ phòng trả lời công khai (Priority: P1)

Khách đã đăng nhập đặt câu hỏi trên trang địa điểm. Chủ cơ sở nhận thông báo và trả lời. Câu hỏi đã trả lời hiện công khai cho mọi người xem.

**Why this priority**: Đây là kênh thay thế nút gọi điện. Phải có trước khi ẩn số điện thoại, nếu không khách không còn cách hỏi trước khi đặt.

**Independent Test**: Khách A hỏi, Chủ cơ sở trả lời, khách B chưa đăng nhập mở trang địa điểm và thấy cả hỏi lẫn đáp.

**Acceptance Scenarios**:

1. **Given** khách đã đăng nhập và địa điểm đang mở, **When** gửi câu hỏi hợp lệ, **Then** câu hỏi được lưu, khách thấy nó ở trạng thái chờ trả lời và Chủ cơ sở nhận thông báo.
2. **Given** câu hỏi chưa trả lời, **When** người khác xem địa điểm, **Then** không thấy câu hỏi đó.
3. **Given** câu hỏi của địa điểm mình, **When** Chủ cơ sở trả lời, **Then** hỏi và đáp hiện công khai và người hỏi nhận thông báo.
4. **Given** câu đã trả lời, **When** Chủ cơ sở sửa câu trả lời, **Then** nội dung mới hiện ra và người hỏi không nhận thêm thông báo.
5. **Given** câu hỏi của địa điểm người khác, **When** Chủ cơ sở trả lời, **Then** hệ thống từ chối.
6. **Given** nội dung có số điện thoại, email hoặc liên kết, **When** gửi câu hỏi hoặc câu trả lời, **Then** hệ thống từ chối và nêu lý do.
7. **Given** khách chưa đăng nhập, hoặc là chủ của địa điểm, **When** gửi câu hỏi, **Then** hệ thống từ chối.
8. **Given** khách đang có 3 câu chưa được trả lời ở một địa điểm, **When** hỏi thêm ở địa điểm đó, **Then** hệ thống từ chối.

---

### User Story 2 - Số điện thoại chỉ mở sát ngày nhận phòng (Priority: P1)

Không ai thấy số của chủ phòng trên trang địa điểm. Khách đã cọc thấy số ở vé khi còn dưới 72 giờ. Chủ cơ sở thấy số và email của khách theo cùng quy tắc.

**Why this priority**: Số công khai khiến khách đặt ngoài nền tảng. Mở số ngay sau cọc vẫn cho phép gọi rồi hủy, vì hủy trước 72 giờ được hoàn 100%.

**Independent Test**: Tạo đơn đã cọc còn 73 giờ và 71 giờ, xem vé và danh sách đơn của Chủ cơ sở; hủy một đơn rồi xem lại.

**Acceptance Scenarios**:

1. **Given** bất kỳ ai xem trang địa điểm, **When** tải chi tiết, **Then** không có số điện thoại của Chủ cơ sở.
2. **Given** đơn đã cọc và còn từ 72 giờ trở lên, **When** khách xem vé, **Then** không thấy số nhưng thấy thời điểm số sẽ mở.
3. **Given** đơn đã cọc và còn dưới 72 giờ, hoặc đang lưu trú, **When** khách xem vé, **Then** thấy số của Chủ cơ sở.
4. **Given** hai trường hợp ở mục 3, **When** Chủ cơ sở xem đơn, **Then** thấy số và email của khách; ở mọi trạng thái khác thì không thấy.
5. **Given** đơn đang mở số, **When** đơn bị hủy, hoàn tất hoặc được báo khách không đến, **Then** hai bên không còn thấy số của nhau.
6. **Given** danh sách khách hàng hoặc khách gần đây trong báo cáo của Chủ cơ sở, **When** xem, **Then** số và email chỉ có ở khách đang có ít nhất một đơn mở số với Chủ cơ sở đó.
7. **Given** Chủ cơ sở tìm đơn hoặc khách bằng email hay số điện thoại, **When** tìm, **Then** không có kết quả nào do khớp email hoặc số, để không đoán được thông tin đang ẩn.
8. **Given** Quản trị viên, **When** xem đơn, **Then** vẫn thấy đủ thông tin liên hệ như hiện nay.

---

### User Story 3 - Quản trị viên ẩn hỏi đáp vi phạm (Priority: P2)

**Why this priority**: Bộ lọc tự động không bắt được mọi cách lách, ví dụ viết số bằng chữ.

**Independent Test**: Ẩn một câu đã trả lời, kiểm tra trang địa điểm, rồi hiện lại.

**Acceptance Scenarios**:

1. **Given** câu hỏi đáp công khai, **When** Quản trị viên ẩn, **Then** không ai thấy trên trang địa điểm nữa, kể cả người hỏi; hiện lại thì trở về như cũ.
2. **Given** câu đã bị ẩn, **When** Chủ cơ sở trả lời hoặc sửa, **Then** hệ thống từ chối.
3. **Given** Quản trị viên, **When** tìm theo nội dung hoặc tên địa điểm, **Then** thấy cả câu chưa trả lời và câu đã ẩn.

### Edge Cases

- Đơn được đặt khi còn dưới 72 giờ: thấy số ngay sau khi trả cọc.
- Đúng 72 giờ: chưa mở số, vì hủy lúc này vẫn được hoàn 100%.
- Đặt theo giờ: tính từ giờ bắt đầu. Đặt theo đêm: tính từ 14:00 ngày nhận phòng.
- Hồ sơ không có số điện thoại: vé báo số đã mở nhưng trống.
- Giá tiền, ngày dạng 25/12/2026, 05-12-2026 hoặc 05.12.2026, số người, diện tích trong câu hỏi: không bị coi là số điện thoại.
- Địa điểm bị khóa, tạm ngưng hoặc xóa: không hỏi được và không xem được hỏi đáp ở trang công khai.
- Hai lần trả lời đầu tiên cùng lúc: người hỏi chỉ nhận một thông báo.
- Khách gửi nhiều câu cùng lúc để vượt giới hạn 3 câu: vẫn bị chặn.
- Chủ cơ sở trả lời đúng lúc Quản trị viên ẩn: không thao tác nào làm mất kết quả của thao tác kia.
- Địa điểm đang tạm ngưng hoặc bị khóa: Chủ cơ sở vẫn trả lời được câu đã nhận.
- Tài khoản người hỏi bị khóa hoặc xóa: câu đã trả lời vẫn hiện.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Người dùng đã đăng nhập, trừ chủ của địa điểm, MUST gửi được câu hỏi dài 1–500 ký tự cho địa điểm đang mở công khai.
- **FR-002**: Hệ thống MUST chặn khi người hỏi đang có 3 câu chưa trả lời và chưa bị ẩn ở cùng địa điểm, kể cả khi gửi đồng thời.
- **FR-003**: Chỉ Chủ cơ sở của địa điểm, trên Web CMS, MUST trả lời và sửa được câu trả lời dài 1–1000 ký tự.
- **FR-004**: Hệ thống MUST từ chối câu hỏi và câu trả lời có số điện thoại Việt Nam viết bằng chữ số (di động, cố định, 1800/1900, kể cả có mã quốc gia, ngoặc, dấu cách, chấm, gạch), email hoặc liên kết, và nêu rõ lý do.
- **FR-005**: Trang địa điểm MUST chỉ hiện câu đã trả lời và không bị ẩn; người hỏi thấy thêm câu chưa trả lời của mình.
- **FR-006**: Hỏi đáp công khai MUST chỉ có tên và ảnh đại diện của người hỏi, MUST NOT có email hoặc số điện thoại.
- **FR-007**: Chủ cơ sở MUST nhận thông báo khi có câu hỏi; người hỏi MUST nhận thông báo, gồm thông báo đẩy, đúng một lần khi có câu trả lời đầu tiên.
- **FR-008**: Chủ cơ sở MUST xem được danh sách câu hỏi của mình, lọc theo địa điểm và đã/chưa trả lời, kèm số câu chưa trả lời.
- **FR-009**: Quản trị viên trên Web CMS MUST xem, tìm, ẩn và hiện lại hỏi đáp.
- **FR-010**: Trang địa điểm MUST NOT trả số điện thoại của Chủ cơ sở cho bất kỳ ai.
- **FR-011**: Thông tin liên hệ MUST chỉ mở khi đơn đã xác nhận cọc, còn dưới 72 giờ tới giờ nhận phòng và chưa qua giờ trả phòng, hoặc khi đang lưu trú. Giờ nhận phòng MUST trùng mốc tính mức hoàn.
- **FR-012**: Vé của khách MUST có tên Chủ cơ sở, số điện thoại khi được mở, và thời điểm mở.
- **FR-013**: Danh sách đơn, chi tiết đơn, danh sách khách hàng và khách gần đây trong báo cáo của Chủ cơ sở MUST chỉ có số và email của khách theo FR-011.
- **FR-014**: Tìm kiếm của Chủ cơ sở MUST NOT khớp theo email hoặc số điện thoại của khách.
- **FR-015**: Quy tắc MUST được áp dụng ở máy chủ, không chỉ ở giao diện.
- **FR-016**: Chính sách hoàn tiền và quyền xem của Quản trị viên MUST NOT thay đổi.

### Key Entities

- **Câu hỏi**: thuộc một địa điểm và một người hỏi; có nội dung, câu trả lời, thời điểm trả lời, trạng thái ẩn.
- **Thông tin liên hệ của đơn**: suy ra từ trạng thái và giờ nhận phòng của đơn, không lưu.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Không có trường số điện thoại hoặc email nào của bên kia được trả cho khách hoặc Chủ cơ sở ngoài điều kiện FR-011. Chữ tự do theo A-04.
- **SC-002**: Khách gửi được câu hỏi từ trang địa điểm trong một bước; thông báo được ghi cùng lúc với câu hỏi.
- **SC-003**: 100% mẫu số điện thoại Việt Nam, email và liên kết trong bộ mẫu kiểm thử bị chặn; 100% mẫu giá dưới 10 tỷ, ngày, giờ và số người không bị chặn nhầm.
- **SC-004**: Toàn bộ kiểm thử tự động có từ trước vẫn đạt, trừ ca kiểm tra đúng hành vi mà spec này đổi.

## Assumptions

- Phạm vi chỉ gồm backend. Giao diện làm sau theo thứ tự CMS, web, mobile.
- Mỗi câu hỏi có một câu trả lời, không có hội thoại nhiều lượt.
- Khách không sửa hoặc xóa câu hỏi; cần gỡ thì Quản trị viên ẩn.
- Việc gấp trước 72 giờ: khách liên hệ hỗ trợ của nền tảng.
- Ca viết số bằng chữ hoặc tên tài khoản mạng xã hội không bị bộ lọc bắt; Quản trị viên xử lý bằng cách ẩn.

## Decision log

| ID | Type | Content | Decision / Assumption | Status | Source | Impact |
|---|---|---|---|---|---|---|
| Q-01 | GAP | Chat riêng hay hỏi đáp công khai? | Hỏi đáp công khai | RESOLVED | Người dùng, 2026-12-23 | US1 |
| Q-02 | GAP | Mốc mở số điện thoại | Đã cọc và còn dưới 72 giờ | RESOLVED | Người dùng, 2026-12-23 | FR-011 |
| A-01 | GAP | Câu chưa trả lời có công khai không? | Chỉ người hỏi, Chủ cơ sở và Quản trị viên thấy, để câu rác không lên trang | ASSUMED | — | FR-005 |
| A-02 | GAP | Giới hạn số câu chờ trả lời | 3 câu mỗi khách mỗi địa điểm | ASSUMED | — | FR-002 |
| A-03 | GAP | Đơn bị báo khách không đến có còn mở số không? | Ẩn; tranh chấp đi qua Quản trị viên | ASSUMED | Spec 013 | US2-5 |
| A-04 | GAP | Ghi chú đơn, tên hiển thị, tên và mô tả địa điểm, đánh giá có thể chứa số điện thoại | Chưa lọc ở đây; ghi là giới hạn đã biết | ASSUMED | Khảo sát code | FR-004, SC-001 |
| C-01 | CONFLICT | Hiến pháp mục IV cố định 24 bảng, tính năng cần thêm 1 bảng | Sửa hiến pháp thành 25 bảng khi được duyệt | OPEN | Hiến pháp 1.2.0 | T002 |
