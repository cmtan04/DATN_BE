# Feature Specification: Gỡ vai trò Chủ cơ sở

**Feature Branch**: `021-revoke-owner-role`

**Created**: 2026-12-24

**Status**: Draft

**Input**: "admin chưa có luồng gỡ vai trò chủ phòng thì phải". Người dùng đã duyệt phương án và lộ trình ở GATE 0. SRS chưa có ca sử dụng này; đề xuất bổ sung thành UC-09.5, cạnh UC-09.2 và UC-09.4.

## Clarifications

### Session 2026-12-24

- Q: Chủ cơ sở còn khoản chi trả chưa chuyển nhưng chưa khai báo tài khoản nhận tiền thì có chặn gỡ không? → A: Không chặn. Vẫn chặn khi khoản đang chuyển, hoặc khi đã có tài khoản nhận tiền.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Quản trị viên gỡ vai trò Chủ cơ sở (Priority: P1)

Quản trị viên chọn một Chủ cơ sở, nhập lý do và xác nhận. Người đó trở lại là Khách hàng; các địa điểm của họ ngừng hiển thị và ngừng nhận đơn.

**Why this priority**: Đây là phần cốt lõi. Hiện chỉ có thể khóa cả tài khoản, khiến người đó mất luôn quyền đặt phòng như khách.

**Independent Test**: Gỡ vai trò của một Chủ cơ sở không còn việc dở dang; kiểm tra vai trò, địa điểm, phiên đăng nhập và thông báo.

**Acceptance Scenarios**:

1. **Given** Chủ cơ sở không còn việc dở dang, **When** Quản trị viên gỡ vai trò kèm lý do, **Then** tài khoản thành Khách hàng và vẫn hoạt động, hồ sơ đã duyệt chuyển sang "Đã thu hồi" kèm lý do, người xử lý và thời điểm.
2. **Given** vừa gỡ xong, **When** khách tìm kiếm hoặc mở trang địa điểm của người đó, **Then** không thấy địa điểm và không đặt được.
3. **Given** vừa gỡ xong, **When** người đó dùng phiên đăng nhập cũ trên bất kỳ thiết bị nào, **Then** bị yêu cầu đăng nhập lại.
4. **Given** đã đăng nhập lại, **When** người đó đặt phòng của người khác, **Then** đặt được như Khách hàng; khi vào Web CMS thì bị từ chối.
5. **Given** vừa gỡ xong, **When** người đó xem thông báo ở ứng dụng dành cho khách, **Then** có đúng một thông báo nêu lý do.
6. **Given** lý do trống hoặc chỉ có khoảng trắng, **When** gửi, **Then** bị từ chối và không có gì thay đổi.
7. **Given** tài khoản là Khách hàng hoặc Quản trị viên, **When** gỡ vai trò, **Then** bị từ chối.

---

### User Story 2 - Chặn khi còn việc dở dang (Priority: P1)

Hệ thống không cho gỡ khi còn khách hoặc tiền phụ thuộc vào Chủ cơ sở, và nói rõ còn gì phải xử lý.

**Why this priority**: Gỡ sớm thì không ai nhận khách, và khoản chi trả có thể bị bỏ quên.

**Independent Test**: Chủ cơ sở có một đơn đã xác nhận; việc gỡ bị chặn kèm số lượng; hoàn tất đơn rồi gỡ được.

**Acceptance Scenarios**:

1. **Given** còn đơn chưa kết thúc, **When** Quản trị viên xem trước hoặc xác nhận gỡ, **Then** thấy số đơn còn lại và việc gỡ bị chặn.
2. **Given** còn đơn khách không đến đang chờ khách phản hồi hoặc đang tranh chấp, **When** gỡ, **Then** bị chặn.
3. **Given** còn khoản chi trả đang được chuyển, **When** gỡ, **Then** bị chặn.
4. **Given** còn khoản chi trả chưa chuyển và đã khai báo tài khoản nhận tiền, **When** gỡ, **Then** bị chặn.
5. **Given** còn khoản chi trả chưa chuyển nhưng chưa khai báo tài khoản nhận tiền, **When** xem trước rồi gỡ, **Then** bản xem trước nêu số khoản và số tiền còn nợ, việc gỡ thành công và các khoản đó giữ nguyên.
6. **Given** bản xem trước báo không còn việc dở dang nhưng một đơn mới vừa vào, **When** xác nhận, **Then** kiểm tra lại và bị chặn.

---

### User Story 3 - Đăng ký lại (Priority: P2)

Người đã bị gỡ vai trò gửi hồ sơ mới và được xét duyệt như lần đầu.

**Why this priority**: Không có đường quay lại thì gỡ nhầm không sửa được.

**Independent Test**: Gỡ vai trò, gửi hồ sơ mới, duyệt; người đó lại là Chủ cơ sở.

**Acceptance Scenarios**:

1. **Given** vai trò đã bị gỡ, **When** gửi hồ sơ mới, **Then** hồ sơ ở trạng thái chờ duyệt; hồ sơ cũ vẫn là "Đã thu hồi".
2. **Given** hồ sơ mới được duyệt, **When** người đó vào Web CMS, **Then** thấy lại các địa điểm cũ ở trạng thái tạm ẩn và tự bật lại được, trừ địa điểm đang bị khóa.

### Edge Cases

- Chủ cơ sở tạo hoặc bật địa điểm đúng lúc đang bị gỡ: hoặc xong trước và bị ẩn theo, hoặc bị từ chối.
- Đơn mới được tạo đúng lúc đang gỡ: hoặc đơn vào trước và việc gỡ bị chặn, hoặc việc gỡ xong trước và đơn bị từ chối.
- Hai Quản trị viên cùng gỡ một người: chỉ một lần có hiệu lực, chỉ một thông báo.
- Tài khoản đang bị khóa: vẫn gỡ được; tài khoản vẫn bị khóa.
- Chủ cơ sở có từ trước, không có hồ sơ đăng ký: vẫn gỡ được, lý do nằm trong thông báo.
- Chủ cơ sở không có địa điểm nào: gỡ được.
- Yêu cầu mở khóa địa điểm đang chờ: được đóng cùng lúc, không để lại trong hàng đợi.
- Đơn mới liên tục vào khi Quản trị viên đang xử lý: khóa địa điểm trước (UC-10.1, có sẵn tùy chọn hủy đơn sắp tới) rồi gỡ.
- Đánh giá, hỏi đáp, đơn cũ và báo cáo doanh thu: giữ nguyên.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Chỉ Quản trị viên trên Web CMS MUST gỡ được vai trò, và chỉ với tài khoản đang là Chủ cơ sở.
- **FR-002**: Lý do MUST bắt buộc, tối đa 500 ký tự.
- **FR-003**: Quản trị viên MUST xem trước được số đơn chưa kết thúc, số khoản và tổng tiền chi trả còn lại, số địa điểm sẽ bị ẩn.
- **FR-004**: Hệ thống MUST chặn việc gỡ khi còn đơn chưa kết thúc: chờ thanh toán, đã xác nhận, đang ở, hoặc khách không đến mà chưa chốt.
- **FR-005**: Hệ thống MUST chặn việc gỡ khi còn khoản chi trả đang được chuyển. Khoản chưa chuyển (kể cả lần chuyển trước thất bại) MUST chặn khi Chủ cơ sở đã khai báo tài khoản nhận tiền, và MUST NOT chặn khi chưa khai báo; khi đó khoản nợ MUST được giữ nguyên và nêu trong bản xem trước.
- **FR-006**: Khi bị chặn, phản hồi MUST nêu số lượng từng loại việc còn lại; hệ thống MUST NOT tự hủy đơn.
- **FR-007**: Điều kiện chặn MUST được kiểm tra lại tại thời điểm xác nhận, an toàn với đơn đến đồng thời.
- **FR-008**: Khi gỡ thành công, các thay đổi sau MUST xảy ra cùng nhau hoặc không xảy ra: vai trò, trạng thái hồ sơ, ẩn mọi địa điểm, đóng yêu cầu mở khóa đang chờ, thu hồi phiên, tạo thông báo.
- **FR-009**: Địa điểm của người không còn là Chủ cơ sở MUST NOT hiển thị công khai hay nhận đơn.
- **FR-010**: Mọi phiên đăng nhập và kết nối thời gian thực hiện có MUST bị thu hồi.
- **FR-011**: Người bị gỡ MUST nhận một thông báo kèm lý do ở ứng dụng dành cho khách, nêu cả số tiền còn nợ nếu có.
- **FR-012**: Người bị gỡ MUST gửi được hồ sơ mới; hồ sơ cũ MUST được giữ làm lịch sử.
- **FR-013**: Khi được duyệt lại, địa điểm cũ MUST ở trạng thái tạm ẩn cho tới khi Chủ cơ sở tự bật; trạng thái khóa MUST giữ nguyên.
- **FR-014**: Dữ liệu lịch sử (đơn, đánh giá, hỏi đáp, chi trả, tài khoản nhận tiền) MUST NOT bị xóa.

### Key Entities

- **Tài khoản**: vai trò chuyển từ Chủ cơ sở về Khách hàng; trạng thái hoạt động hay bị khóa không đổi.
- **Hồ sơ Chủ cơ sở**: thêm trạng thái "Đã thu hồi" với lý do, người xử lý, thời điểm.
- **Địa điểm**: thuộc về tài khoản như cũ, chuyển sang tạm ẩn.
- **Đơn đặt, Khoản chi trả**: chỉ dùng để xét điều kiện chặn.

## Success Criteria *(mandatory)*

- **SC-001**: Quản trị viên gỡ xong vai trò của một Chủ cơ sở không còn việc dở dang trong dưới 1 phút.
- **SC-002**: 100% lần gỡ bị chặn đều nêu đúng số việc còn lại.
- **SC-003**: Không có đơn chưa kết thúc nào thuộc về người không còn là Chủ cơ sở, kể cả khi đặt và gỡ đồng thời.
- **SC-004**: Ngay sau khi gỡ, không địa điểm nào của người đó đặt được và không phiên cũ nào dùng được.

## Assumptions

- Phạm vi repo này là backend. Giao diện Web CMS làm sau ở `cms-datn` với spec riêng.
- Web và ứng dụng di động không cần sửa: sau khi gỡ, trạng thái đăng ký của tài khoản trở về "chưa đăng ký" nên biểu mẫu gửi hồ sơ hiện lại.
- Hoàn tiền cho khách do Quản trị viên xử lý, không phụ thuộc Chủ cơ sở, nên không chặn việc gỡ.
- Người bị gỡ khi chưa khai báo tài khoản nhận tiền chỉ khai báo và nhận khoản còn nợ được sau khi được duyệt lại; tới lúc đó khoản này vẫn nằm trong hàng đợi chi trả của Quản trị viên.
- Không có thao tác hoàn tác riêng; gỡ nhầm thì duyệt hồ sơ mới.

## Decision log

| ID | Type | Content | Decision / Assumption | Status | Source | Impact |
|---|---|---|---|---|---|---|
| C-01 | GAP | Còn đơn hoặc khoản chi trả thì sao? | Chặn, báo số lượng, không tự hủy đơn | CONFIRMED | GATE 0 | FR-004, FR-006 |
| C-02 | GAP | Sau khi gỡ có đăng ký lại được không? | Được; hồ sơ cũ thành "Đã thu hồi" | CONFIRMED | GATE 0 | FR-012 |
| Q-01 | CONFLICT | Khoản chi trả chưa chuyển của người chưa khai báo tài khoản: không trả được, nên nếu chặn thì không bao giờ gỡ được | Không chặn khi chưa có tài khoản nhận tiền; giữ nguyên khoản nợ, nêu số tiền trước khi xác nhận | RESOLVED | Người dùng, 2026-12-24 | FR-005 |
| A-01 | GAP | Địa điểm khi được duyệt lại | Tạm ẩn, chủ cơ sở tự bật | ASSUMED | — | FR-013 |
| A-02 | GAP | Yêu cầu mở khóa đang chờ | Tự đóng khi gỡ | ASSUMED | — | FR-008 |
| A-03 | GAP | Gỡ khi tài khoản đang bị khóa | Cho phép, vẫn khóa | ASSUMED | — | Edge Cases |
| A-04 | GAP | Xem lại lý do, người gỡ, thời điểm gỡ | Chỉ lưu; chưa có màn hình hay API để xem lại | ASSUMED | analyze F4 | US1 |
| A-05 | GAP | Số "chủ cơ sở mới" của tháng họ được duyệt | Giảm đi sau khi gỡ; doanh thu không đổi | ASSUMED | analyze F5 | R5 |
