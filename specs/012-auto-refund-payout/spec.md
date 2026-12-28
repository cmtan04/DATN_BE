# Feature Specification: Hoàn cọc và chi trả tự động sau khi Quản trị viên duyệt

**Feature Branch**: `012-auto-refund-payout`

**Created**: 2026-12-22

**Status**: Draft

**Input**: User description: "Đã config xong tài khoản chi trên payOS. Automate luồng chuyển tiền hoàn cọc, nhưng vẫn cần admin duyệt: admin có thể duyệt hoàn tiền từng tài khoản, hoặc duyệt toàn bộ"

## Clarifications

### Session 2026-12-22

- Q: Khoản chia phí hủy cho Chủ cơ sở có dùng chung luồng duyệt và chuyển tự động không? → A: Có, làm cả hai trong đợt này.
- Q: Ai được sửa tài khoản nhận tiền của khách khi chuyển lỗi? → A: Chính Khách hàng, sau đó Quản trị viên duyệt lại.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Duyệt một yêu cầu, tiền tự chuyển (UC-10.4) (Priority: P1)

Quản trị viên mở một yêu cầu hoàn cọc đang chờ duyệt, kiểm tra số tiền và tài khoản nhận rồi bấm duyệt. Hệ thống tự chuyển tiền từ tài khoản chi, theo dõi kết quả và báo cho Khách hàng khi tiền đã đi.

**Why this priority**: Đây là phần thay thế việc chuyển khoản bằng tay. Duyệt toàn bộ chỉ là lặp lại bước này.

**Independent Test**: Duyệt một yêu cầu với cổng chi giả lập trả lần lượt thành công, thất bại và mất kết nối, rồi so trạng thái yêu cầu, số lệnh chi đã tạo và thông báo của khách.

**Acceptance Scenarios**:

1. **Given** yêu cầu đang chờ duyệt có đủ thông tin nhận tiền, **When** Quản trị viên duyệt, **Then** yêu cầu chuyển sang đang chuyển tiền và đúng một lệnh chi được tạo với đúng số tiền hoàn, ngân hàng và số tài khoản.
2. **Given** yêu cầu đang chuyển tiền, **When** cổng chi báo thành công, **Then** yêu cầu hoàn tất, giao dịch là đã hoàn tiền, mã tham chiếu ngân hàng được lưu và khách nhận thông báo trên ứng dụng, email và thông báo đẩy.
3. **Given** yêu cầu đang chuyển tiền, **When** cổng chi báo thất bại, bị hủy hoặc bị hoàn lại, **Then** yêu cầu chuyển sang chuyển tiền lỗi kèm lý do, Quản trị viên được báo và khách chưa nhận thông báo hoàn tất.
4. **Given** hai Quản trị viên cùng duyệt một yêu cầu, hoặc một người bấm hai lần, **When** cả hai thao tác đến nơi, **Then** chỉ một lệnh chi được tạo.
5. **Given** yêu cầu không ở trạng thái chờ duyệt hoặc chuyển tiền lỗi, **When** duyệt, **Then** hệ thống từ chối và không tạo lệnh chi.

---

### User Story 2 - Duyệt toàn bộ (Priority: P1)

Quản trị viên xem số yêu cầu đủ điều kiện, tổng tiền và số dư tài khoản chi, rồi duyệt tất cả bằng một lần xác nhận.

**Why this priority**: Người dùng yêu cầu trực tiếp, vì duyệt từng khoản không kịp khi có nhiều đơn.

**Independent Test**: Tạo nhiều yêu cầu gồm cả yêu cầu thiếu mã ngân hàng, duyệt toàn bộ, rồi so danh sách đã nhận, danh sách bị bỏ qua và số lệnh chi.

**Acceptance Scenarios**:

1. **Given** có nhiều yêu cầu chờ duyệt, **When** Quản trị viên mở xác nhận duyệt toàn bộ, **Then** hệ thống hiện số yêu cầu đủ điều kiện, tổng tiền, số dư tài khoản chi và số yêu cầu bị bỏ qua kèm lý do.
2. **Given** Quản trị viên đã xem tổng, **When** xác nhận, **Then** chỉ những yêu cầu có trong tổng đó được duyệt; yêu cầu phát sinh sau khi xem không được duyệt theo.
3. **Given** danh sách hoặc tổng tiền đã đổi so với lúc xem, **When** xác nhận, **Then** hệ thống không duyệt khoản nào và yêu cầu xem lại.
4. **Given** số dư nhỏ hơn tổng tiền, **When** xác nhận, **Then** hệ thống không duyệt khoản nào và nêu số tiền còn thiếu.
5. **Given** một lệnh chi trong đợt bị lỗi, **When** hệ thống xử lý đợt duyệt, **Then** các yêu cầu còn lại vẫn được chuyển và kết quả của từng yêu cầu được ghi riêng.

---

### User Story 3 - Không bao giờ chuyển hai lần khi mất kết nối (Priority: P1)

Khi không rõ lệnh chi đã được nhận hay chưa, hệ thống đi tìm lại lệnh cũ thay vì tạo lệnh mới.

**Why this priority**: Tiền chuyển thừa rất khó đòi lại.

**Independent Test**: Giả lập mất kết nối trước và sau khi cổng chi nhận lệnh, dừng máy chủ giữa chừng, rồi đếm số lệnh chi.

**Acceptance Scenarios**:

1. **Given** cổng chi đã nhận lệnh nhưng phản hồi bị mất, **When** hệ thống kiểm tra lại, **Then** hệ thống tìm thấy lệnh cũ, tiếp tục theo dõi và không tạo lệnh khác.
2. **Given** máy chủ dừng ngay sau khi duyệt, **When** máy chủ chạy lại, **Then** yêu cầu được xử lý tiếp mà không cần thao tác của Quản trị viên và chỉ có một lệnh chi.
3. **Given** chưa xác định được kết quả, **When** Quản trị viên duyệt lại, từ chối hoặc đánh dấu đã chuyển tay, **Then** hệ thống từ chối cho đến khi biết kết quả.
4. **Given** lệnh đã gửi quá 24 giờ chưa có kết quả, đã hết số lần gửi lại, hoặc dữ liệu trên cổng chi lệch bản đã chốt, **When** hệ thống kiểm tra định kỳ, **Then** Quản trị viên nhận đúng một cảnh báo cho mỗi loại sự cố và lệnh không tự chuyển sang lỗi.
5. **Given** lệnh đã được cảnh báo, **When** Quản trị viên đối chiếu trên trang của cổng chi rồi ghi "đã chuyển" kèm mã giao dịch hoặc "chưa chuyển" kèm ghi chú, **Then** hệ thống tra lại cổng chi ngay lúc đó và chỉ nhận kết luận khi nó không trái với cổng chi; người kết luận được lưu.
6. **Given** lệnh chưa được cảnh báo, không tra được cổng chi, hoặc cổng chi cho thấy lệnh còn đang xử lý hay tạm giữ, **When** Quản trị viên tìm cách kết luận tay, **Then** hệ thống từ chối.
7. **Given** lệnh đã duyệt nhưng chưa từng được gửi, **When** Quản trị viên hủy lệnh, **Then** yêu cầu chuyển sang chuyển tiền lỗi và không có tiền nào được chuyển.

---

### User Story 4 - Xử lý yêu cầu bị lỗi (Priority: P2)

Quản trị viên thấy vì sao chuyển tiền thất bại và chọn chuyển lại, từ chối, hoặc ghi nhận đã chuyển tay.

**Why this priority**: Khách nhập sai tài khoản là tình huống thường gặp; nếu không có lối ra, khoản hoàn sẽ kẹt.

**Independent Test**: Làm một lệnh chi thất bại rồi thử từng lối xử lý.

**Acceptance Scenarios**:

1. **Given** yêu cầu chuyển tiền lỗi, **When** Quản trị viên duyệt lại, **Then** hệ thống tạo một lần chuyển mới, giữ lịch sử lần trước.
2. **Given** yêu cầu chờ duyệt, chuyển tiền lỗi hoặc chờ khách cập nhật, **When** Quản trị viên nhận chuyển tay, **Then** yêu cầu bị giữ cho người đó và không thể được duyệt tự động; **When** người đó nhập mã giao dịch, **Then** yêu cầu hoàn tất; **When** người đó trả lại vì chưa chuyển, **Then** yêu cầu về chờ duyệt, hoặc về chuyển tiền lỗi nếu trước đó từng lỗi hay từng bị yêu cầu sửa tài khoản, để không lọt vào duyệt toàn bộ.
3. **Given** yêu cầu chuyển tiền lỗi, **When** Quản trị viên từ chối kèm lý do, **Then** xử lý như từ chối yêu cầu đang chờ duyệt.
4. **Given** yêu cầu chờ duyệt hoặc chuyển tiền lỗi do sai tài khoản nhận, **When** Quản trị viên yêu cầu khách cập nhật tài khoản kèm lý do, **Then** yêu cầu chuyển sang chờ khách cập nhật và khách được báo trên ứng dụng, email và thông báo đẩy.
5. **Given** yêu cầu đang chờ khách cập nhật, **When** Khách hàng sở hữu đơn gửi tài khoản hợp lệ, **Then** yêu cầu trở lại chờ duyệt với tài khoản mới, Quản trị viên được báo và khách nhận email xác nhận thay đổi.
6. **Given** yêu cầu không ở trạng thái chờ khách cập nhật, hoặc người gửi không sở hữu đơn, **When** gửi tài khoản mới, **Then** hệ thống từ chối và giữ nguyên tài khoản.
7. **Given** bất kỳ trạng thái nào, **When** Quản trị viên tìm cách đổi số tài khoản hoặc tên chủ tài khoản của khách, **Then** hệ thống không có thao tác nào cho phép.

---

### User Story 5 - Khách chọn ngân hàng từ danh sách (UC-04.4) (Priority: P2)

Khi hủy đơn được hoàn tiền, Khách hàng chọn ngân hàng trong danh sách thay vì tự gõ tên.

**Why this priority**: Chuyển tự động cần xác định chính xác ngân hàng nhận.

**Independent Test**: Hủy đơn với ngân hàng trong danh sách, ngoài danh sách và bằng ứng dụng bản cũ chỉ gửi tên ngân hàng.

**Acceptance Scenarios**:

1. **Given** đơn được hoàn tiền, **When** khách chọn ngân hàng hợp lệ và nhập số tài khoản hợp lệ, **Then** yêu cầu hoàn cọc đủ điều kiện chuyển tự động.
2. **Given** mã ngân hàng hoặc số tài khoản không hợp lệ, **When** hủy đơn, **Then** hệ thống từ chối và đơn không đổi.
3. **Given** ứng dụng bản cũ chỉ gửi tên ngân hàng, **When** tên khớp chính xác một ngân hàng đã biết, **Then** hệ thống tự gắn ngân hàng đó; **When** không khớp, **Then** yêu cầu vẫn được tạo nhưng Quản trị viên phải chọn ngân hàng trước khi duyệt.

---

### User Story 6 - Chi phí hủy cho Chủ cơ sở bằng cùng luồng duyệt (Priority: P1)

Quản trị viên duyệt từng khoản hoặc toàn bộ khoản chi phí hủy cho Chủ cơ sở; hệ thống tự chuyển tới tài khoản Chủ cơ sở đã khai báo.

**Why this priority**: Đây là nửa còn lại của việc chuyển tay hiện nay, và dùng lại toàn bộ phần chuyển tiền của US-1 đến US-3.

**Independent Test**: Duyệt khoản chi khi Chủ cơ sở có và chưa có tài khoản, đổi tài khoản giữa chừng, rồi làm lệnh chi thất bại và duyệt lại.

**Acceptance Scenarios**:

1. **Given** khoản chờ chi và Chủ cơ sở đã khai báo tài khoản, **When** duyệt, **Then** hệ thống chốt tài khoản, tạo đúng một lệnh chi, và khi thành công thì ghi đã chi kèm mã tham chiếu và báo Chủ cơ sở.
2. **Given** Chủ cơ sở chưa khai báo tài khoản, **When** duyệt từng khoản, **Then** hệ thống từ chối; **When** duyệt toàn bộ, **Then** khoản đó bị bỏ qua kèm lý do.
3. **Given** khoản đang được chuyển tự động, **When** Chủ cơ sở đổi tài khoản, **Then** lệnh đang chạy vẫn theo tài khoản đã chốt.
4. **Given** khoản đang được chuyển tự động, **When** Quản trị viên xác nhận chuyển tay hoặc trả về hàng chờ, **Then** hệ thống từ chối.
5. **Given** lệnh chi thất bại, **When** Quản trị viên duyệt lại, **Then** hệ thống dùng tài khoản Chủ cơ sở đang khai báo lúc đó.
6. **Given** khoản đang được một Quản trị viên chuyển tay, **When** duyệt tự động, **Then** hệ thống từ chối.

### Edge Cases

- Cổng chi chưa được cấu hình: duyệt tự động bị từ chối với thông báo rõ ràng; ghi nhận chuyển tay vẫn dùng được và máy chủ vẫn khởi động.
- Không đọc được số dư: duyệt toàn bộ bị từ chối; duyệt từng khoản vẫn được phép.
- Số tiền dưới mức tối thiểu hoặc vượt hạn mức của cổng chi: khoản đó chuyển sang lỗi kèm lý do, các khoản khác không ảnh hưởng.
- Lệnh chi bị cổng chi tạm giữ: vẫn là đang chuyển tiền, không tính là lỗi.
- Số tiền hoặc tài khoản trên lệnh tìm lại không khớp yêu cầu: không tự hoàn tất, báo Quản trị viên.
- Khách mở lịch sử đơn trong lúc đang chuyển hoặc bị lỗi: thấy "đang xử lý hoàn tiền", không thấy lỗi kỹ thuật. Khi cần cập nhật tài khoản, khách thấy yêu cầu và lý do.
- Khách không cập nhật tài khoản: Quản trị viên có thể rút lại yêu cầu cập nhật, nhận chuyển tay hoặc từ chối.
- Khách nhập nhầm số tài khoản nhưng số đó có thật và thuộc người khác: tiền sẽ đi. Hệ thống so tên người nhận do cổng chi trả về với tên khách khai và cảnh báo khi khác nhau, nhưng chỉ biết được sau khi đã chuyển.
- Tài khoản nhận đổi giữa lúc xem và lúc bấm duyệt: hệ thống từ chối và yêu cầu xem lại.
- Chủ cơ sở đã khai báo bằng một trong năm mã ngân hàng sai trước đây: người vận hành kiểm tra và yêu cầu khai báo lại trước khi bật kênh chi.
- Tài khoản Quản trị viên bị khóa sau khi duyệt: lệnh đã duyệt vẫn chạy tiếp.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Chỉ Quản trị viên dùng Web CMS MUST được duyệt, xem số dư tài khoản chi và xem số tài khoản đầy đủ của khách.
- **FR-002**: Hệ thống MUST NOT chuyển tiền hoàn cọc khi chưa có lần duyệt của Quản trị viên.
- **FR-003**: Quản trị viên MUST duyệt được từng yêu cầu.
- **FR-004**: Quản trị viên MUST xem trước và duyệt được toàn bộ yêu cầu chờ duyệt đủ điều kiện trong một lần xác nhận. Yêu cầu chuyển tiền lỗi không nằm trong duyệt toàn bộ.
- **FR-005**: Duyệt từng khoản và duyệt toàn bộ MUST chỉ áp dụng cho đúng yêu cầu, số tiền và tài khoản nhận mà Quản trị viên đã xem.
- **FR-006**: Hệ thống MUST chốt số tiền, ngân hàng và tài khoản nhận tại lúc duyệt, và lệnh chi MUST dùng đúng bản đã chốt.
- **FR-007**: Mỗi lần duyệt MUST tạo tối đa một lệnh chi, kể cả khi bấm lặp, có nhiều Quản trị viên, mất kết nối hoặc máy chủ khởi động lại.
- **FR-008**: Khi không rõ kết quả, hệ thống MUST tìm lại lệnh cũ trước khi có bất kỳ lần gửi nào khác, và MUST NOT coi lỗi kết nối là thất bại.
- **FR-009**: Hệ thống MUST tự theo dõi lệnh chi đến khi có kết quả cuối.
- **FR-010**: Yêu cầu MUST chỉ hoàn tất khi cổng chi xác nhận đã chuyển thành công, hoặc khi Quản trị viên ghi nhận chuyển tay.
- **FR-011**: Khi thất bại, hệ thống MUST lưu lý do, báo Quản trị viên và cho phép duyệt lại, từ chối hoặc ghi nhận chuyển tay.
- **FR-012**: Khi đang chuyển tiền, hệ thống MUST NOT cho duyệt lại, từ chối hoặc ghi nhận chuyển tay, trừ kết luận đối soát theo FR-024.
- **FR-013**: Ghi nhận chuyển tay MUST yêu cầu mã giao dịch ngân hàng.
- **FR-014**: Hệ thống MUST lưu lịch sử từng lần chuyển: người duyệt, thời điểm, số tiền, tài khoản nhận, kết quả, lý do lỗi, mã tham chiếu.
- **FR-015**: Khách hàng MUST nhận đúng một thông báo hoàn tất, chỉ sau khi tiền đã chuyển thành công.
- **FR-016**: Yêu cầu thiếu mã ngân hàng MUST NOT được duyệt cho đến khi Quản trị viên chọn ngân hàng tương ứng với tên khách đã khai.
- **FR-017**: Khi hủy đơn được hoàn tiền, hệ thống MUST kiểm tra ngân hàng và số tài khoản trước khi hủy, và vẫn nhận yêu cầu từ ứng dụng bản cũ.
- **FR-018**: Khóa kết nối và số tài khoản đầy đủ MUST NOT xuất hiện trong nhật ký hệ thống hoặc thông báo.
- **FR-019**: Doanh thu nền tảng MUST chỉ trừ tiền hoàn khi yêu cầu đã hoàn tất.
- **FR-020**: Khoản chi phí hủy cho Chủ cơ sở MUST dùng cùng quy tắc duyệt, chốt tài khoản, chống chuyển trùng, theo dõi và lưu lịch sử như hoàn cọc (FR-002 đến FR-012, FR-014, FR-018). Duyệt toàn bộ thực hiện riêng cho từng loại.
- **FR-021**: Luồng chuyển tay hiện có của khoản chi cho Chủ cơ sở MUST tiếp tục hoạt động làm dự phòng, và MUST NOT chạy đồng thời với chuyển tự động trên cùng một khoản.
- **FR-022**: Chỉ Khách hàng sở hữu đơn MUST được đổi tài khoản nhận tiền hoàn, và chỉ khi Quản trị viên đã yêu cầu cập nhật.
- **FR-023**: Quản trị viên MUST NOT đổi được số tài khoản hoặc tên chủ tài khoản của khách. Chọn ngân hàng theo FR-016 chỉ áp dụng khi ngân hàng chưa xác định.
- **FR-024**: Hệ thống MUST NOT tự coi một lệnh có thể đã được gửi là thất bại chỉ vì không tìm thấy; lệnh đó MUST chờ Quản trị viên kết luận sau khi đối chiếu, và hệ thống MUST từ chối kết luận trái với trạng thái cổng chi trả về lúc đó.
- **FR-025**: Chuyển tay cho khách MUST bắt đầu bằng việc giữ yêu cầu, và yêu cầu đang được giữ MUST NOT được duyệt tự động.
- **FR-026**: Khi tên người nhận do cổng chi trả về khác tên đã khai, hệ thống MUST cảnh báo Quản trị viên.
- **FR-027**: Danh sách ngân hàng MUST khớp danh sách VietQR chính thức và MUST chỉ cho chọn ngân hàng nhận được chuyển khoản.

### Key Entities

- **Yêu cầu hoàn cọc**: khoản tiền phải trả khách sau khi hủy đơn; có số tiền, tài khoản nhận và trạng thái chờ duyệt, đang chuyển, đang chuyển tay, chuyển lỗi, chờ khách cập nhật, hoàn tất, bị từ chối.
- **Khoản chi cho Chủ cơ sở**: phần phí hủy thuộc về Chủ cơ sở; có thêm trạng thái chuyển lỗi.
- **Lần chuyển tiền**: một lần duyệt và lệnh chi tương ứng, thuộc về một yêu cầu hoàn cọc hoặc một khoản chi cho Chủ cơ sở; giữ bản chốt số tiền, tài khoản nhận, người duyệt, kết quả và mã tham chiếu.
- **Tài khoản chi**: nguồn tiền trên cổng chi, có số dư do Quản trị viên nạp.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Quản trị viên duyệt 50 yêu cầu trong dưới 1 phút thao tác, không nhập thông tin ngân hàng nào.
- **SC-002**: Trong mọi kịch bản bấm lặp, duyệt đồng thời, mất kết nối và khởi động lại được kiểm thử, số khoản bị chuyển hai lần bằng 0.
- **SC-003**: Sau khi cổng chi có kết quả cuối, yêu cầu và thông báo của khách được cập nhật trong 2 phút.
- **SC-004**: 100% khoản hoàn tất tự động có mã tham chiếu, người duyệt và thời điểm.
- **SC-005**: Tổng tiền các yêu cầu hoàn tất khớp tổng tiền các lần chuyển thành công cộng các khoản ghi nhận chuyển tay, tính riêng cho hoàn cọc và cho Chủ cơ sở.

## Assumptions

- Quản trị viên tự nạp tiền vào tài khoản chi; hệ thống không tự nạp.
- Chính sách và công thức tính tiền hoàn không đổi.
- Phí dịch vụ của cổng chi do nền tảng chịu, không trừ vào tiền khách nhận.
- Cổng chi không có môi trường thử; kiểm thử tự động dùng cổng giả lập, lần chạy với tiền thật do người dùng thực hiện.
- Đợt này gồm phần máy chủ. Web CMS, Web khách và ứng dụng di động làm tiếp theo ở từng repo; ứng dụng bản cũ vẫn hoạt động.
- Việc tiền bị trả lại sau khi lệnh đã báo thành công được đối soát tay.

## Decision log

| ID | Type | Content | Decision / Assumption | Status | Source | Impact |
|---|---|---|---|---|---|---|
| Q-01 | GAP | Mức tự động | Quản trị viên duyệt từng khoản hoặc toàn bộ, hệ thống tự chuyển | RESOLVED | Người dùng, 2026-12-22 | FR-002–FR-004 |
| Q-02 | GAP | Khoản chi cho Chủ cơ sở có tự động luôn không? | Có, làm cả hai trong đợt này | RESOLVED | Người dùng, 2026-12-22 | FR-020, FR-021, US-6 |
| Q-03 | GAP | Ai sửa tài khoản nhận sai của khách? | Chính Khách hàng, khi Quản trị viên yêu cầu | RESOLVED | Người dùng, 2026-12-22 | FR-022, FR-023, US-4 |
| A-04 | GAP | Ứng dụng bản cũ chỉ gửi tên ngân hàng | Khớp chính xác thì tự gắn, không thì Quản trị viên chọn | ASSUMED | US-5 | FR-016, FR-017 |
| A-05 | GAP | Khoản lỗi có nằm trong duyệt toàn bộ? | Không, phải xem và duyệt lại riêng | ASSUMED | US-2 | FR-004 |
| A-06 | GAP | Khách thấy gì khi chuyển lỗi? | Vẫn là đang xử lý hoàn tiền, trừ khi cần khách cập nhật tài khoản | ASSUMED | Edge Cases | FR-015 |
| A-07 | GAP | Bao lâu thì cảnh báo lệnh treo? | 24 giờ | ASSUMED | US-3 | FR-009 |
| C-08 | CONFLICT | SRS UC-10.4 mô tả Quản trị viên chuyển khoản rồi xác nhận | Theo người dùng: hệ thống tự chuyển sau khi duyệt; chuyển tay là dự phòng. Quyển đồ án cần cập nhật | CONFIRMED | Người dùng, 2026-12-22 | US-1, US-4 |
| A-10 | GAP | Khách nhập nhầm số tài khoản có thật của người khác | Chỉ cảnh báo được sau khi chuyển; chấp nhận rủi ro | ASSUMED | Soát độc lập | FR-026 |
| A-11 | GAP | Lệnh không rõ kết quả thì ai kết luận? | Quản trị viên, sau khi xem trên payOS; hệ thống không tự kết luận | ASSUMED | Soát độc lập | FR-024 |
| A-12 | CONFLICT | Tài khoản Chủ cơ sở đã lưu với năm mã ngân hàng sai | Không tự xóa hay sửa; bước phát hành đếm và xử lý tay, dự kiến không có dòng nào | ASSUMED | Đối chiếu VietQR 2026-12-22 | FR-027 |
| A-09 | GAP | Khách đổi tài khoản có cần nhập mật khẩu? | Không; chỉ đổi được khi Quản trị viên yêu cầu và có email báo | ASSUMED | US-4 | FR-022 |
