# Feature Specification: Yêu cầu mở khóa và sửa địa điểm đang bị khóa

**Feature Branch**: `018-location-unlock-request`

**Created**: 2026-12-23

**Status**: Draft

**Input**: "phòng mà bị khóa thì phải có cách nào để chủ phòng liên hệ với admin để mở khóa phòng... Và cho phép chỉnh sửa phòng khi phòng đang bị khóa nữa. Về việc upload video..." Phạm vi đã được người dùng duyệt ở GATE 0. SRS: UC-07.3, UC-07.4, UC-07.5 (3a), UC-10.1.

## Clarifications

### Session 2026-12-23

- Quét theo danh mục của `/speckit-clarify`: không có điểm chặn. Bốn điểm nghiệp vụ đã được duyệt ở GATE 0 (A-01 đến A-04).
- Các điểm còn lại đảo lại dễ, không đụng tiền hay cam kết với khách, đã được duyệt ở GATE 2 (A-05 đến A-08).
- Một xung đột với hiến pháp về số bảng dữ liệu: C-01.
- `/speckit-analyze` phát hiện chi tiết công khai không đủ dữ liệu để sửa rồi lưu lại; ghi ở FR-001.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Sửa địa điểm đang ẩn hoặc bị khóa (Priority: P1)

Chủ cơ sở mở địa điểm của mình dù nó đang ẩn hay bị khóa, thấy đủ thông tin, ảnh, video, dịch vụ và lý do khóa, rồi sửa để khắc phục.

**Why this priority**: UC-10.1 yêu cầu chủ cơ sở khắc phục trước khi được mở khóa. Hiện không xem được ảnh và dịch vụ nên không khắc phục được.

**Independent Test**: Khóa một địa điểm có ảnh và dịch vụ; chủ cơ sở xem được đủ, đổi ảnh và dịch vụ, và khách vẫn không thấy địa điểm.

**Acceptance Scenarios**:

1. **Given** địa điểm bị khóa có lý do, **When** chủ cơ sở xem chi tiết, **Then** thấy mọi thông tin như khi đang hoạt động, kèm lý do và thời điểm khóa.
2. **Given** địa điểm đang ẩn, **When** chủ cơ sở xem chi tiết, **Then** thấy đủ thông tin, không có lý do khóa.
3. **Given** địa điểm bị khóa, **When** chủ cơ sở đổi mô tả, giá, ảnh, video, dịch vụ, **Then** thay đổi được lưu và địa điểm vẫn bị khóa.
4. **Given** địa điểm bị khóa, **When** chủ cơ sở bật hoạt động lại, **Then** bị từ chối.
5. **Given** địa điểm của người khác, **When** chủ cơ sở xem chi tiết, **Then** bị từ chối.
6. **Given** địa điểm có dịch vụ đang tạm tắt và bộ tệp đúng quy tắc, **When** chủ cơ sở mở chi tiết rồi lưu lại không đổi gì, **Then** dịch vụ, địa chỉ và bộ tệp còn nguyên.
7. **Given** địa điểm bị khóa, **When** khách mở trang của nó, **Then** vẫn báo không tìm thấy và không lộ lý do khóa.

---

### User Story 2 - Gửi yêu cầu mở khóa (Priority: P1)

Chủ cơ sở gửi lời nhắn xin mở khóa và theo dõi kết quả.

**Why this priority**: Hiện không có kênh nào để chủ cơ sở liên hệ Quản trị viên.

**Independent Test**: Gửi yêu cầu cho địa điểm bị khóa; Quản trị viên nhận thông báo, chủ cơ sở thấy trạng thái đang chờ.

**Acceptance Scenarios**:

1. **Given** địa điểm bị khóa, chưa có yêu cầu đang chờ, **When** chủ cơ sở gửi lời nhắn, **Then** yêu cầu ở trạng thái đang chờ và mọi Quản trị viên đang hoạt động nhận thông báo.
2. **Given** đã có yêu cầu đang chờ, **When** gửi thêm, kể cả gửi hai lần cùng lúc, **Then** bị từ chối, chỉ có một yêu cầu đang chờ.
3. **Given** địa điểm không bị khóa, **When** gửi yêu cầu, **Then** bị từ chối.
4. **Given** yêu cầu trước bị từ chối, **When** gửi lại, **Then** được nhận như yêu cầu mới.
5. **Given** có yêu cầu trong lần khóa hiện tại, **When** chủ cơ sở xem chi tiết địa điểm, **Then** thấy yêu cầu mới nhất, trạng thái và lý do từ chối nếu có.
6. **Given** địa điểm được mở khóa rồi bị khóa lại, **When** xem chi tiết, **Then** không thấy yêu cầu của lần khóa trước.

---

### User Story 3 - Quản trị viên xử lý yêu cầu (Priority: P1)

Quản trị viên xem danh sách yêu cầu, xem lại địa điểm, rồi mở khóa hoặc từ chối kèm lý do.

**Why this priority**: Không có bước này thì yêu cầu không đi đến đâu.

**Independent Test**: Hai yêu cầu; mở khóa một, từ chối một; chủ cơ sở nhận đúng kết quả của từng cái.

**Acceptance Scenarios**:

1. **Given** có yêu cầu ở nhiều trạng thái, **When** Quản trị viên lọc yêu cầu đang chờ, **Then** thấy đúng các yêu cầu đó, cái gửi trước xếp trước, kèm tên địa điểm, chủ cơ sở, lý do khóa và số yêu cầu đang chờ.
2. **Given** yêu cầu đang chờ, **When** xem địa điểm, **Then** Quản trị viên thấy đủ thông tin, ảnh, video, dịch vụ dù địa điểm bị khóa.
3. **Given** yêu cầu đang chờ, **When** Quản trị viên mở khóa địa điểm, từ hàng đợi hay từ danh sách địa điểm, **Then** yêu cầu thành đã chấp nhận, lý do khóa bị xóa, chủ cơ sở nhận một thông báo.
4. **Given** yêu cầu đang chờ, **When** từ chối kèm lý do, **Then** địa điểm vẫn khóa và chủ cơ sở nhận thông báo có lý do.
5. **Given** từ chối không kèm lý do, **When** gửi, **Then** bị từ chối.
6. **Given** yêu cầu đã được xử lý, **When** Quản trị viên khác từ chối nó, **Then** báo đã được xử lý, kết quả cũ giữ nguyên.
7. **Given** địa điểm đã mở khóa, **When** mở khóa lần nữa, **Then** không gửi thêm thông báo.

---

### User Story 4 - Video đi cùng ảnh (Priority: P2)

Chủ cơ sở thêm một video giới thiệu; ảnh bìa trên danh sách luôn là ảnh.

**Why this priority**: UC-07.4 cho phép video. Việc nhận tệp video đã có; còn thiếu quy tắc để video không thay ảnh bìa.

**Independent Test**: Lưu địa điểm có video đứng đầu; ảnh bìa ở danh sách là ảnh đầu tiên.

**Acceptance Scenarios**:

1. **Given** 1 video và ít nhất 1 ảnh, tổng không quá 8 tệp, **When** lưu, **Then** thành công và giữ đúng thứ tự.
2. **Given** chỉ có video, hoặc có từ 2 video, **When** lưu, **Then** bị từ chối và nêu lý do.
3. **Given** video xếp trước ảnh, **When** xem bất kỳ danh sách địa điểm nào, **Then** ảnh bìa là ảnh đầu tiên.

### Edge Cases

- Địa điểm bị khóa trước khi có tính năng này: chưa có lý do lưu lại; chi tiết trả lý do trống, vẫn gửi yêu cầu được.
- Khóa lại địa điểm đang khóa (để hủy tiếp đơn): giữ lý do đầu tiên; nếu chưa có thì ghi lý do vừa nhập.
- Quản trị viên mở khóa đúng lúc chủ cơ sở gửi yêu cầu: hoặc yêu cầu được chấp nhận, hoặc bị từ chối vì địa điểm không còn khóa; không bao giờ còn yêu cầu đang chờ ở địa điểm đã mở.
- Hai Quản trị viên cùng mở khóa và từ chối một yêu cầu: chỉ một kết quả được ghi.
- Lời nhắn chỉ có khoảng trắng hoặc quá dài: báo lỗi dữ liệu vào.
- Chủ cơ sở sửa địa điểm khi yêu cầu đang chờ: được; Quản trị viên luôn thấy bản mới nhất.
- Mở khóa xong địa điểm vẫn ẩn; thông báo nhắc chủ cơ sở tự bật hoạt động.
- Địa điểm cũ chỉ có video: danh sách không có ảnh bìa.
- Địa điểm cũ có từ 2 video: sửa thông tin khác bình thường, chỉ khi lưu lại bộ tệp mới phải theo quy tắc.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Chủ cơ sở MUST xem được chi tiết đầy đủ của địa điểm mình sở hữu ở mọi trạng thái, đủ để lưu lại nguyên trạng mà không mất dịch vụ, địa chỉ hay tệp nào (riêng bộ tệp cũ trái FR-015 thì phải sửa cho đúng trước khi lưu lại bộ tệp); địa điểm của người khác MUST bị từ chối.
- **FR-002**: Chi tiết cho chủ cơ sở và Quản trị viên MUST có lý do khóa, thời điểm khóa và yêu cầu mới nhất của lần khóa hiện tại.
- **FR-003**: Chủ cơ sở MUST sửa được mọi thông tin của địa điểm đang ẩn hoặc bị khóa; việc sửa MUST NOT đổi trạng thái khóa.
- **FR-004**: Khách MUST NOT thấy địa điểm bị khóa, lý do khóa hay yêu cầu mở khóa ở bất kỳ đâu. Hai ngoại lệ có từ trước, giữ nguyên: địa điểm khách đã lưu vẫn nằm trong danh sách đã lưu với dấu bị khóa (UC-03), và khách có đơn bị hủy do khóa được báo lý do hủy (spec 013).
- **FR-005**: Khi khóa, lý do và thời điểm MUST được lưu; khi mở khóa MUST được xóa.
- **FR-006**: Chủ cơ sở MUST gửi được yêu cầu kèm lời nhắn bắt buộc, tối đa 1000 ký tự, chỉ cho địa điểm mình sở hữu đang bị khóa.
- **FR-007**: Mỗi địa điểm MUST có tối đa một yêu cầu đang chờ, kể cả khi gửi đồng thời.
- **FR-008**: Yêu cầu mới MUST tạo thông báo cho mọi Quản trị viên đang hoạt động.
- **FR-009**: Quản trị viên MUST xem được danh sách yêu cầu có phân trang, lọc theo trạng thái, tìm theo tên địa điểm hoặc tên, email chủ cơ sở, kèm tổng số đang chờ không phụ thuộc bộ lọc.
- **FR-010**: Quản trị viên MUST xem được chi tiết đầy đủ của mọi địa điểm.
- **FR-011**: Mở khóa địa điểm MUST chuyển yêu cầu đang chờ của nó thành đã chấp nhận, trong cùng một lần ghi.
- **FR-012**: Từ chối MUST có lý do, tối đa 500 ký tự, chỉ áp dụng cho yêu cầu đang chờ, và báo cho chủ cơ sở.
- **FR-013**: Yêu cầu đã xử lý MUST lưu người xử lý và thời điểm.
- **FR-014**: Mở khóa địa điểm không bị khóa MUST NOT gửi thông báo.
- **FR-015**: Bộ tệp của địa điểm khi được gửi lên MUST có ít nhất 1 ảnh và tối đa 1 video, tổng tối đa 8.
- **FR-016**: Ảnh bìa ở mọi danh sách địa điểm MUST là ảnh, không bao giờ là video.
- **FR-017**: Các chức năng trên MUST chỉ dùng được trên CMS, đúng vai trò. Mọi trường đang có MUST giữ nguyên tên và kiểu.

### Key Entities

- **Yêu cầu mở khóa**: thuộc một địa điểm và người gửi; có lời nhắn, trạng thái (đang chờ, đã chấp nhận, bị từ chối), lý do từ chối, người và thời điểm xử lý.
- **Địa điểm**: thêm lý do khóa và thời điểm khóa.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Ở 100% ca kiểm thử, chủ cơ sở xem và sửa được mọi trường của địa điểm bị khóa; khách không thấy địa điểm đó.
- **SC-002**: Gửi 10 yêu cầu cùng lúc cho một địa điểm luôn chỉ có đúng 1 được nhận.
- **SC-003**: Sau khi mở khóa, 0 yêu cầu còn ở trạng thái đang chờ của địa điểm đó.
- **SC-004**: Mỗi yêu cầu được xử lý tạo đúng 1 thông báo kết quả cho chủ cơ sở.
- **SC-005**: Toàn bộ ca kiểm thử hiện có đạt. Chỉ được sửa ca dựng dữ liệu giả cho cách ghi mới, không sửa kết quả mong đợi.

## Assumptions

- Chỉ một video vì ảnh là nội dung chính, dung lượng video tối đa 50 MB đã có sẵn.
- Dữ liệu yêu cầu được giữ lại để xem lịch sử, không tự xóa.
- Ngoài phạm vi: màn hình CMS (làm sau, ở `cms-datn`), trò chuyện qua lại, đính kèm tệp vào yêu cầu, email, khiếu nại tài khoản bị khóa, số đếm trên trang tổng quan Admin, thử tải tệp thật lên Cloudinary.

## Decision log

| ID | Type | Content | Decision / Assumption | Status | Source | Impact |
|---|---|---|---|---|---|---|
| A-01 | GAP | Sửa xong có tự mở khóa không? | Không, chờ Quản trị viên | CONFIRMED | Người dùng duyệt GATE 0 | FR-003 |
| A-02 | GAP | Mở khóa xong có tự hoạt động lại không? | Không, chủ cơ sở tự bật, như hiện nay | CONFIRMED | Người dùng duyệt GATE 0 | US-3 |
| A-03 | GAP | Gửi nhiều yêu cầu | Một yêu cầu đang chờ mỗi địa điểm; bị từ chối thì gửi lại được | CONFIRMED | Người dùng duyệt GATE 0 | FR-007 |
| A-04 | GAP | Số video | Tối đa 1, tính trong 8 tệp, phải có ít nhất 1 ảnh | CONFIRMED | Người dùng duyệt GATE 0 | FR-015 |
| A-05 | GAP | Địa điểm đã khóa từ trước chưa có lý do lưu lại | Để trống, không dò lại từ thông báo cũ | CONFIRMED | `/speckit-clarify`, duyệt ở GATE 2 | FR-002 |
| A-06 | GAP | Khóa lại với lý do khác khi đang khóa | Giữ lý do đầu, vì chủ cơ sở đã được báo lý do đó | CONFIRMED | `/speckit-clarify`, duyệt ở GATE 2 | FR-005 |
| A-07 | GAP | Chủ cơ sở có rút lại yêu cầu được không? | Không, vì không gây hại gì khi để chờ | CONFIRMED | `/speckit-clarify`, duyệt ở GATE 2 | US-2 |
| A-08 | GAP | Quản trị viên có xem được chi tiết địa điểm bị khóa không? Hiện chưa có | Có, để kiểm tra chủ cơ sở đã khắc phục | CONFIRMED | `/speckit-clarify`, duyệt ở GATE 2 | FR-010 |
| C-01 | CONFLICT | Hiến pháp mục IV cố định 25 bảng, tính năng cần thêm 1 bảng | Sửa hiến pháp thành 26 bảng khi được duyệt | CONFIRMED (duyệt ở GATE 2) | Hiến pháp 1.3.0 | T002 |
