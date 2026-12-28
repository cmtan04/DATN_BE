# Feature Specification: Yêu cầu mở khóa tài khoản

**Feature Branch**: `023-account-unlock-request`

**Created**: 2026-12-24

**Status**: Approved (GATE 2, 2026-12-24)

**Input**: "check lại cái yêu cầu mở khóa: dùng cho cả user bị admin khóa tài khoản". Người dùng duyệt chạy `speckit-flow-full` ở GATE 0, bắt đầu từ `be-datn`. SRS: UC-09.2, FR-9.1. Nối tiếp spec 018 (yêu cầu mở khóa địa điểm), nơi phần này từng nằm ngoài phạm vi.

## Clarifications

### Session 2026-12-24

- Q: Khi Quản trị viên mở khóa hoặc từ chối, hệ thống báo cho người bị khóa bằng cách nào? → A: Hiện ở màn đăng nhập và gửi thêm email.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Biết vì sao tài khoản bị khóa (Priority: P1)

Người bị khóa đăng nhập đúng email và mật khẩu, được báo tài khoản bị khóa, kèm lý do và thời điểm khóa.

**Why this priority**: Hiện lý do chỉ nằm trong thông báo của tài khoản, mà người bị khóa không đăng nhập được nên không đọc được.

**Independent Test**: Khóa một tài khoản kèm lý do; đăng nhập đúng mật khẩu thấy lý do, sai mật khẩu không thấy gì về việc khóa.

**Acceptance Scenarios**:

1. **Given** tài khoản đã xác thực email bị khóa có lý do, **When** đăng nhập đúng mật khẩu, **Then** không vào được và thấy lý do, thời điểm khóa.
2. **Given** tài khoản bị khóa, **When** đăng nhập sai mật khẩu, **Then** chỉ báo sai thông tin đăng nhập, giống mọi tài khoản khác.
3. **Given** Quản trị viên khóa tài khoản mà không nhập lý do, **When** xác nhận, **Then** bị từ chối và tài khoản không đổi.
4. **Given** tài khoản được mở khóa, **When** đăng nhập, **Then** vào bình thường và không còn lý do khóa cũ.

---

### User Story 2 - Gửi yêu cầu mở khóa tài khoản (Priority: P1)

Người bị khóa, là Khách hàng hay Chủ cơ sở, gửi lời nhắn xin mở khóa mà không cần đăng nhập được, sau đó theo dõi kết quả ở màn đăng nhập.

**Why this priority**: Đây là nhu cầu chính; hiện không có kênh nào.

**Independent Test**: Gửi yêu cầu bằng email, mật khẩu và lời nhắn; Quản trị viên nhận thông báo, người gửi đăng nhập lại thấy yêu cầu đang chờ.

**Acceptance Scenarios**:

1. **Given** tài khoản đã xác thực email bị khóa, chưa có yêu cầu đang chờ, **When** gửi đúng email, mật khẩu và lời nhắn, **Then** yêu cầu ở trạng thái đang chờ và mọi Quản trị viên đang hoạt động nhận thông báo.
2. **Given** email không tồn tại hoặc mật khẩu sai, **When** gửi, **Then** báo sai thông tin đăng nhập, không lộ tài khoản có tồn tại hay bị khóa.
3. **Given** đã có yêu cầu đang chờ, **When** gửi thêm, kể cả nhiều lần cùng lúc, **Then** bị từ chối, chỉ có một yêu cầu đang chờ.
4. **Given** tài khoản không bị khóa, **When** gửi, **Then** bị từ chối.
5. **Given** yêu cầu trước bị từ chối, **When** gửi lại, **Then** được nhận như yêu cầu mới.
6. **Given** có yêu cầu trong lần khóa hiện tại, **When** đăng nhập đúng mật khẩu, **Then** thấy trạng thái yêu cầu mới nhất và lý do từ chối nếu có.
7. **Given** tài khoản được mở rồi bị khóa lại, **When** đăng nhập, **Then** không thấy yêu cầu của lần khóa trước.
8. **Given** gửi yêu cầu thành công, **When** xem kết quả, **Then** người gửi không nhận được phiên đăng nhập nào.

---

### User Story 3 - Quản trị viên xử lý yêu cầu (Priority: P1)

Quản trị viên xem danh sách yêu cầu mở khóa tài khoản, rồi mở khóa hoặc từ chối kèm lý do.

**Why this priority**: Không có bước này thì yêu cầu không đi đến đâu.

**Independent Test**: Hai yêu cầu; mở khóa một, từ chối một; mỗi người gửi nhận đúng kết quả.

**Acceptance Scenarios**:

1. **Given** có yêu cầu ở nhiều trạng thái, **When** lọc yêu cầu đang chờ, **Then** thấy đúng các yêu cầu đó, cái gửi trước xếp trước, kèm họ tên, email, vai trò, lý do khóa và tổng số đang chờ.
2. **Given** yêu cầu đang chờ, **When** Quản trị viên mở khóa tài khoản, từ hàng đợi hay từ danh sách người dùng, **Then** yêu cầu thành đã chấp nhận, người gửi đăng nhập lại được và nhận một email.
3. **Given** yêu cầu đang chờ, **When** từ chối kèm lý do, **Then** tài khoản vẫn khóa, người gửi thấy lý do từ chối ở màn đăng nhập và nhận một email có lý do đó.
4. **Given** từ chối không kèm lý do, **When** gửi, **Then** bị từ chối.
5. **Given** yêu cầu đã được xử lý, **When** Quản trị viên khác từ chối nó, **Then** báo đã được xử lý, kết quả cũ giữ nguyên.

### Edge Cases

- Tài khoản bị khóa trước khi có tính năng này: lý do trống, vẫn gửi yêu cầu được.
- Khóa lại tài khoản đang khóa: giữ lý do và thời điểm đầu tiên, không báo thêm; nếu chưa có lý do thì ghi lý do vừa nhập, thời điểm khóa vẫn để trống vì không biết.
- Mở khóa tài khoản đang hoạt động: không đổi gì, không báo thêm.
- Quản trị viên mở khóa đúng lúc người dùng gửi yêu cầu: hoặc yêu cầu được chấp nhận, hoặc bị từ chối vì tài khoản không còn khóa; không bao giờ còn yêu cầu đang chờ ở tài khoản đã mở.
- Hai Quản trị viên cùng mở khóa và từ chối một yêu cầu: chỉ một kết quả được ghi.
- Lời nhắn chỉ có khoảng trắng hoặc quá dài: báo lỗi dữ liệu vào.
- Người bị khóa quên mật khẩu: đặt lại bằng mã gửi qua email như hiện nay, tài khoản vẫn bị khóa, rồi gửi yêu cầu bằng mật khẩu mới.
- Tài khoản bị khóa chuyển sang "ngừng hoạt động": yêu cầu đang chờ được đóng là bị từ chối với lý do "Tài khoản đã bị ngừng hoạt động", người gửi nhận email như mọi lần từ chối. Màn đăng nhập chỉ báo tài khoản ngừng hoạt động, không hiện yêu cầu.
- Gửi email lỗi: kết quả xử lý vẫn được giữ, người gửi vẫn thấy ở màn đăng nhập, trừ khi tài khoản ngừng hoạt động (A-06).
- Mở khóa tài khoản không có yêu cầu đang chờ: không gửi email.
- Tài khoản bị khóa chưa xác thực email: chỉ báo bị khóa, không kèm lý do; gửi yêu cầu bị từ chối cho tới khi xác thực email. Lý do: người lạ có thể đăng ký lại bằng email đó và đặt mật khẩu mới. Đặt lại mật khẩu bằng mã gửi qua email cũng xác thực email, sau đó gửi được.
- Dò mật khẩu qua chức năng gửi yêu cầu: bị giới hạn số lần như đăng nhập.
- Quản trị viên bị Quản trị viên khác khóa: gửi yêu cầu được như mọi tài khoản.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Khi khóa tài khoản, Quản trị viên MUST nhập lý do, tối đa 500 ký tự; lý do và thời điểm khóa MUST được lưu và MUST được xóa khi mở khóa.
- **FR-002**: Người bị khóa đã xác thực email, đăng nhập đúng mật khẩu, MUST thấy lý do, thời điểm khóa và yêu cầu mới nhất của lần khóa hiện tại.
- **FR-003**: Sai email hoặc mật khẩu MUST NOT làm lộ tài khoản có tồn tại, bị khóa, lý do hay yêu cầu mở khóa.
- **FR-004**: Người bị khóa đã xác thực email MUST gửi được yêu cầu bằng email, mật khẩu và lời nhắn bắt buộc, tối đa 1000 ký tự, mà không cần phiên đăng nhập; việc gửi MUST NOT cấp phiên.
- **FR-005**: Chỉ tài khoản đang bị khóa và đã xác thực email MUST gửi được yêu cầu.
- **FR-006**: Mỗi tài khoản MUST có tối đa một yêu cầu đang chờ, kể cả khi gửi đồng thời.
- **FR-007**: Việc gửi yêu cầu MUST bị giới hạn số lần theo cùng mức với đăng nhập.
- **FR-008**: Yêu cầu mới MUST tạo thông báo trên CMS cho mọi Quản trị viên đang hoạt động.
- **FR-009**: Quản trị viên MUST xem được danh sách yêu cầu có phân trang, lọc theo trạng thái, tìm theo tên hoặc email, kèm tổng số đang chờ không phụ thuộc bộ lọc.
- **FR-010**: Mở khóa tài khoản MUST chuyển yêu cầu đang chờ thành đã chấp nhận trong cùng một lần ghi.
- **FR-011**: Từ chối MUST có lý do, tối đa 500 ký tự, chỉ áp dụng cho yêu cầu đang chờ.
- **FR-012**: Yêu cầu đã xử lý MUST lưu người xử lý và thời điểm.
- **FR-013**: Người gửi MUST thấy kết quả ở màn đăng nhập (trừ khi tài khoản ngừng hoạt động) và MUST nhận đúng một email khi yêu cầu được chấp nhận hoặc bị từ chối (kèm lý do từ chối). Gửi email lỗi MUST NOT làm hỏng hay hoàn tác việc xử lý.
- **FR-014**: Khóa vẫn MUST hủy tức thì mọi phiên đang có; Quản trị viên vẫn MUST NOT tự khóa mình.
- **FR-015**: Khóa tài khoản đang khóa hoặc mở tài khoản đang hoạt động MUST NOT gửi thêm thông báo.
- **FR-016**: Chức năng xử lý yêu cầu MUST chỉ dùng được bởi Quản trị viên trên CMS. Yêu cầu mở khóa địa điểm MUST giữ nguyên hành vi.

### Key Entities

- **Yêu cầu mở khóa tài khoản**: thuộc một tài khoản; có lời nhắn, trạng thái (đang chờ, đã chấp nhận, bị từ chối), lý do từ chối, người và thời điểm xử lý.
- **Tài khoản**: thêm lý do khóa và thời điểm khóa.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100% người bị khóa sau khi có tính năng này, đã xác thực email, xem được lý do khóa ở lần đăng nhập đúng mật khẩu đầu tiên.
- **SC-002**: Gửi 10 yêu cầu cùng lúc cho một tài khoản luôn chỉ có đúng 1 được nhận.
- **SC-003**: Sau khi mở khóa, 0 yêu cầu của tài khoản đó còn đang chờ.
- **SC-004**: Ở 100% ca kiểm thử sai mật khẩu, phản hồi của tài khoản bị khóa giống hệt tài khoản thường và email không tồn tại.
- **SC-005**: Mỗi yêu cầu được Quản trị viên xử lý tạo đúng 1 email kết quả; 0 kết quả bị mất khi email lỗi.
- **SC-006**: Toàn bộ ca kiểm thử hiện có đạt; chỉ được sửa ca khóa tài khoản không có lý do (FR-001) và ca chờ thông báo khi mở tài khoản đang hoạt động (FR-015), cùng phần khai báo phụ thuộc của ca dựng service bằng tay, không đổi kết quả mong đợi.

## Assumptions

- Khi email đã xác thực, mật khẩu là bằng chứng chủ tài khoản, vì người bị khóa không có phiên.
- Dữ liệu yêu cầu được giữ lại, không tự xóa.
- Ngoài phạm vi của repo này: màn hình CMS, web và mobile (làm sau theo thứ tự `cms-datn`, `fe-datn`, `mobile-app`), trò chuyện qua lại, đính kèm tệp, khóa có thời hạn.

## Decision log

| ID | Type | Content | Decision / Assumption | Status | Source | Impact |
|---|---|---|---|---|---|---|
| Q-01 | GAP | Báo kết quả cho người bị khóa bằng cách nào? | Hiện ở màn đăng nhập và gửi email | RESOLVED | Người dùng trả lời ở GATE 1, 2026-12-24 | FR-013 |
| A-01 | GAP | Xác minh người gửi khi không có phiên | Email và mật khẩu, giới hạn số lần như đăng nhập | CONFIRMED (duyệt ở GATE 2) | Đề xuất ở GATE 0 | FR-004, FR-007 |
| A-02 | GAP | Bị từ chối có gửi lại được không? | Được, như yêu cầu mở khóa địa điểm | CONFIRMED (duyệt ở GATE 2) | Spec 018, A-03 | US-2 |
| A-03 | GAP | Tài khoản đã khóa từ trước chưa có lý do | Để trống, không dò lại từ thông báo cũ | CONFIRMED (duyệt ở GATE 2) | Spec 018, A-05 | FR-002 |
| A-04 | GAP | Khóa lại với lý do khác khi đang khóa | Giữ lý do đầu | CONFIRMED (duyệt ở GATE 2) | Spec 018, A-06 | FR-001 |
| A-05 | GAP | Tài khoản bị khóa chưa xác thực email | Không trả lý do, không nhận yêu cầu, vì mật khẩu chưa chứng minh được chủ email | CONFIRMED (duyệt ở GATE 2) | `/speckit-analyze` F3 | FR-002, FR-005 |
| A-06 | GAP | Tài khoản bị khóa chuyển sang ngừng hoạt động | Yêu cầu đang chờ bị từ chối, chỉ báo qua email | CONFIRMED (duyệt ở GATE 2) | `/speckit-analyze` F4 | FR-013 |
| C-01 | CONFLICT | SRS UC-09.2 yêu cầu nhập lý do khi khóa; hệ thống đang cho bỏ trống | Theo SRS. CMS hiện tại khóa không lý do sẽ báo lỗi tới khi CMS được sửa | CONFIRMED (duyệt ở GATE 2) | SRS UC-09.2, bước 2 | FR-001 |
| C-02 | CONFLICT | Hiến pháp mục IV cố định 26 bảng, tính năng cần thêm 1 bảng | Sửa hiến pháp thành 27 bảng khi được duyệt | CONFIRMED (duyệt ở GATE 2) | Hiến pháp 1.4.0 | GATE 2 |
