# Feature Specification: Đóng đơn đúng cách khi lỗi không do khách, khách không đến hoặc quên trả phòng

**Feature Branch**: `013-booking-closure`

**Created**: 2026-12-22

**Status**: Draft

**Input**: User description: "Lập đặc tả nhóm 3: (1) chủ cơ sở và admin không có cách nào hủy đơn, khách tự hủy thì mất cọc dù không có lỗi; (2) khách không đến thì đơn nằm mãi ở đã xác nhận, chủ cơ sở không được chia gì; (3) chủ cơ sở không bấm trả phòng thì khách không đánh giá được"

## Clarifications

### Session 2026-12-22

- Q: Ai được hủy đơn khách đã trả cọc khi lỗi không phải do khách? → A: Chỉ Quản trị viên; mọi trường hợp hoàn 100% cọc.
- Q: Khách đã trả cọc nhưng không đến thì chia tiền cọc thế nào? → A: Chia 50/50, giống khách hủy muộn.
- Q: Khách đã nhận phòng nhưng Chủ cơ sở không bấm trả phòng thì khi nào đơn tự hoàn tất? → A: 24 giờ sau giờ trả phòng.
- Q: Khi khóa địa điểm còn đơn sắp tới đã trả cọc thì xử lý các đơn đó thế nào? → A: Quản trị viên chọn lúc khóa: hủy hết và hoàn 100%, hoặc giữ đơn.
- Q: Đơn cũ đã quá hạn từ trước khi phát hành xử lý thế nào? → A: Đóng thành khách không đến, không chia tiền.
- Q: Làm sao để Chủ cơ sở không lợi dụng "khách không đến" nhằm nhận nửa cọc? → A: Không tự chia. Chủ cơ sở phải chủ động báo, khách có 24 giờ để phản hồi, Quản trị viên phân xử khi khách phản đối.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Quản trị viên hủy đơn, khách nhận lại toàn bộ cọc (Priority: P1)

Cơ sở không phục vụ được khách (hỏng phòng, trùng khách, vi phạm). Quản trị viên mở đơn, nhập lý do và hủy. Khách được báo ngay, khai báo tài khoản nhận tiền và nhận lại đủ tiền cọc.

**Why this priority**: Hiện khách phải tự hủy và có thể mất cọc dù không có lỗi. Đây là tình huống gây thiệt hại trực tiếp cho khách.

**Independent Test**: Hủy một đơn đã trả cọc còn dưới 24 giờ tới giờ nhận phòng, rồi so số tiền hoàn, phần chia cho Chủ cơ sở, phòng trống và thông báo của hai bên.

**Acceptance Scenarios**:

1. **Given** đơn đã xác nhận, khách chưa nhận phòng, **When** Quản trị viên hủy kèm lý do, **Then** đơn chuyển sang đã hủy, tiền hoàn bằng 100% cọc bất kể còn bao lâu tới giờ nhận phòng, và Chủ cơ sở không được chia khoản nào.
2. **Given** Quản trị viên vừa hủy đơn đã trả cọc, **When** khách mở đơn, **Then** khách thấy đơn bị hủy bởi hệ thống, lý do và yêu cầu khai báo tài khoản nhận tiền.
3. **Given** khách đã khai báo tài khoản hợp lệ, **When** Quản trị viên duyệt hoàn tiền, **Then** khoản hoàn đi theo đúng luồng duyệt và chuyển tiền hiện có.
4. **Given** đơn chưa thanh toán, **When** Quản trị viên hủy, **Then** đơn bị hủy, liên kết thanh toán bị đóng và không phát sinh hoàn tiền.
5. **Given** đơn đã hoàn tất, đã hủy hoặc đã chốt là khách không đến, **When** Quản trị viên hủy, **Then** hệ thống từ chối và nêu trạng thái hiện tại.
6. **Given** lý do bị bỏ trống, **When** Quản trị viên hủy, **Then** hệ thống từ chối và đơn không đổi.
7. **Given** Quản trị viên và Khách hàng cùng hủy một đơn, hoặc Chủ cơ sở đang nhận phòng cho đơn đó, **When** các thao tác đến cùng lúc, **Then** chỉ một thao tác có hiệu lực và chỉ một yêu cầu hoàn tiền được tạo.
8. **Given** Chủ cơ sở ghi khống là khách đã nhận phòng, đơn chưa hoàn tất, **When** Quản trị viên hủy kèm lý do, **Then** khách được hoàn 100% và Chủ cơ sở không được chia.
9. **Given** khoản hoàn của đơn do Quản trị viên hủy, **When** Quản trị viên tìm cách từ chối khoản đó, hoặc rút yêu cầu khai tài khoản khi khách chưa khai, **Then** hệ thống từ chối.

---

### User Story 2 - Khóa địa điểm không bỏ rơi khách đã đặt (Priority: P1)

Khi khóa một địa điểm, Quản trị viên biết còn bao nhiêu đơn sắp tới đã trả cọc và những đơn đó được xử lý rõ ràng.

**Why this priority**: Hiện khóa địa điểm chỉ báo Chủ cơ sở. Khách vẫn giữ đơn "đã xác nhận" tới một nơi có thể không đón khách.

**Independent Test**: Khóa địa điểm có đơn sắp tới, đơn đang lưu trú và đơn đã qua, rồi so trạng thái từng đơn và thông báo của khách.

**Acceptance Scenarios**:

1. **Given** địa điểm có đơn sắp tới, **When** Quản trị viên mở thao tác khóa, **Then** hệ thống cho biết số đơn đã trả cọc và tổng tiền cọc phải hoàn nếu hủy hết.
2. **Given** địa điểm có đơn sắp tới, **When** Quản trị viên khóa và chọn hủy hết, **Then** đúng những đơn đã đếm ở bước xem (khách chưa nhận phòng và chưa qua giờ trả phòng) được hủy như User Story 1, lý do khóa là lý do hủy; **When** chọn giữ đơn, **Then** các đơn không đổi và vẫn nhận phòng được.
3. **Given** khách đang lưu trú tại địa điểm, **When** địa điểm bị khóa, **Then** đơn đó không bị ảnh hưởng.

---

### User Story 3 - Khách không đến, có hỏi lại khách trước khi chia cọc (Priority: P1)

Khách trả cọc nhưng không đến. Chủ cơ sở báo "khách không đến", khách có 24 giờ để phản hồi, rồi cọc mới được chia. Nếu không ai báo, đơn tự đóng và không chia cho ai.

**Why this priority**: Đơn đang treo mãi. Nếu tự động chia tiền thì Chủ cơ sở có lợi khi cố ý không nhận phòng cho khách đã đến: được thêm nửa cọc và tránh được đánh giá.

**Independent Test**: Với cùng một đơn quá giờ trả phòng, thử lần lượt: báo và khách im lặng, báo và khách phản đối, không ai báo; so trạng thái, khoản chi, thông báo và quyền đánh giá.

**Acceptance Scenarios**:

1. **Given** đơn đã trả cọc, không có lượt nhận phòng, đã qua giờ trả phòng chưa quá 24 giờ, **When** Chủ cơ sở báo khách không đến, **Then** đơn chuyển sang khách không đến ở bước chờ khách phản hồi, khách nhận thông báo, email và thông báo đẩy nêu hạn phản hồi, và chưa có khoản chi nào.
2. **Given** đơn đang chờ khách phản hồi, **When** hết 24 giờ mà khách không phản đối, **Then** đơn được chốt và tạo đúng một khoản chi bằng một nửa cọc, vẫn chờ Quản trị viên duyệt.
3. **Given** đơn đang chờ khách phản hồi, **When** khách báo "tôi đã đến" kèm mô tả, **Then** đơn chuyển sang tranh chấp, không khoản chi nào được tạo và Quản trị viên được báo.
4. **Given** đơn đang tranh chấp, **When** Quản trị viên kết luận khách đã ở, **Then** đơn hoàn tất, khách đánh giá được, doanh thu tính như đơn hoàn tất và Chủ cơ sở không được chia cọc.
5. **Given** đơn đang tranh chấp, **When** Quản trị viên kết luận khách không đến, **Then** đơn được chốt và khoản chi được tạo như kịch bản 2.
6. **Given** đơn đang chờ phản hồi hoặc tranh chấp vì cơ sở không đón khách, **When** Quản trị viên hủy đơn theo User Story 1, **Then** khách được hoàn 100% và Chủ cơ sở không được chia.
7. **Given** không ai báo gì, **When** hết 24 giờ kể từ giờ trả phòng, **Then** đơn tự chuyển sang khách không đến, không chia cọc cho ai; khách vẫn có 24 giờ để báo đã đến.
8. **Given** đơn chưa qua giờ trả phòng, đã quá 24 giờ, không thuộc cơ sở của mình hoặc khách đã nhận phòng, **When** Chủ cơ sở báo khách không đến, **Then** hệ thống từ chối.
9. **Given** đơn đã quá giờ trả phòng, **When** Khách hàng bấm hủy, **Then** hệ thống từ chối.
10. **Given** khoản chi có nguồn khách không đến, **When** Quản trị viên xem danh sách khoản chi, **Then** thấy nguồn khoản chi, số đơn khách không đến do Chủ cơ sở đó báo, tổng số đơn đã kết thúc và khách có phản hồi hay không; duyệt toàn bộ bỏ qua khoản này để phải xem riêng.

---

### User Story 4 - Tự hoàn tất đơn khi Chủ cơ sở không bấm trả phòng (Priority: P2)

Khách đã nhận phòng và đã rời đi. Chủ cơ sở không xác nhận trả phòng, nên hệ thống tự hoàn tất đơn để khách đánh giá được.

**Why this priority**: Chủ cơ sở có thể tránh đánh giá xấu bằng cách không bấm trả phòng. Không có thiệt hại tiền trực tiếp nên xếp sau.

**Independent Test**: Để một đơn đã nhận phòng trôi qua giờ trả phòng 24 giờ, rồi thử gửi đánh giá và xem doanh thu.

**Acceptance Scenarios**:

1. **Given** đơn đã nhận phòng, **When** hết 24 giờ kể từ giờ trả phòng mà chưa có xác nhận, **Then** đơn tự hoàn tất, khách được mời đánh giá và gửi đánh giá được.
2. **Given** đơn đã tự hoàn tất, **When** xem báo cáo, **Then** doanh thu được tính vào ngày trả phòng đã đặt, không phải ngày hệ thống đóng đơn.
3. **Given** chưa hết 24 giờ, **When** Chủ cơ sở xác nhận trả phòng, **Then** đơn hoàn tất như hiện nay và không bị xử lý lần hai.

### Edge Cases

- Máy chủ dừng nhiều ngày: khi chạy lại, mọi đơn quá hạn được đóng, mỗi đơn đúng một lần.
- Một đơn bị lỗi khi đóng: các đơn khác vẫn được xử lý, đơn lỗi được thử lại ở lượt sau.
- Đơn cũ đã quá hạn từ trước khi phát hành: được đóng thành khách không đến, không tạo khoản chi cho Chủ cơ sở.
- Đặt theo giờ: "giờ trả phòng" là giờ kết thúc đã đặt; đặt theo đêm là 12:00 trưa ngày trả, giờ Việt Nam.
- Số tiền cọc lẻ: đồng lẻ thuộc về nền tảng, như phí hủy hiện nay.
- Quản trị viên hủy trong lúc khách đang quét mã thanh toán: tiền đến sau khi hủy được báo đối soát như hiện nay.
- Khách phản hồi đúng lúc hết hạn: phản hồi được nhận nếu đơn chưa chốt; đã chốt thì từ chối và hướng dẫn liên hệ hỗ trợ.
- Khách không thấy thông báo, hoặc thấy nhưng bỏ qua vì không mất thêm tiền: khoản chi vẫn phải qua Quản trị viên duyệt; đây là rủi ro còn lại.
- Máy chủ dừng suốt 24 giờ sau giờ trả phòng: Chủ cơ sở mất hạn báo và không được chia; đơn đó xử lý ngoài hệ thống.
- Khách nói dối là đã đến: Quản trị viên phân xử; không có tiền nào đi khi đang tranh chấp.
- Khách không khai báo tài khoản sau khi Quản trị viên hủy: khoản hoàn vẫn ở trạng thái chờ khách cập nhật; Quản trị viên có thể liên hệ và chuyển tay.
- Chủ cơ sở chưa khai báo tài khoản ngân hàng: khoản chia vẫn được ghi nhận và nhắc khai báo.
- Địa điểm hoặc Chủ cơ sở đã bị khóa khi đơn được đóng: tiền vẫn chia theo cùng quy tắc.
- Ứng dụng bản cũ chưa biết trạng thái "khách không đến": vẫn mở được lịch sử đơn, không bị lỗi.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Chỉ Quản trị viên dùng Web CMS MUST hủy được đơn của người khác. Chủ cơ sở MUST NOT tự hủy đơn của khách.
- **FR-002**: Quản trị viên MUST hủy được đơn chờ thanh toán, đơn đã xác nhận, đơn đã nhận phòng chưa hoàn tất, và đơn khách không đến chưa chốt; và MUST nhập lý do.
- **FR-003**: Khi Quản trị viên hủy đơn đã trả cọc, khoản hoàn MUST bằng 100% cọc, không phụ thuộc thời điểm hủy, và MUST NOT tạo khoản chia cho Chủ cơ sở.
- **FR-004**: Quản trị viên MUST NOT nhập hộ tài khoản nhận tiền của khách. Khoản hoàn MUST bắt đầu ở trạng thái chờ khách cập nhật tài khoản và chỉ được chuyển tự động sau khi khách khai báo; chuyển tay vẫn dùng được. Khi khách chưa khai, khoản hoàn MUST luôn quay về trạng thái chờ này để khách còn khai được. Khoản hoàn của đơn do Quản trị viên hủy MUST NOT bị từ chối.
- **FR-005**: Sau khi hủy, phòng MUST được trả về lịch trống ngay và liên kết thanh toán còn mở MUST được đóng.
- **FR-006**: Khách và Chủ cơ sở MUST được báo khi Quản trị viên hủy, kèm lý do; khách MUST nhận thêm email và thông báo đẩy vì cần khai báo tài khoản.
- **FR-007**: Hệ thống MUST lưu ai hủy, vai trò, lý do và thời điểm; khách MUST phân biệt được đơn mình tự hủy với đơn bị hủy bởi hệ thống.
- **FR-008**: Khi khóa địa điểm, Quản trị viên MUST thấy số đơn sắp tới đã trả cọc và tổng tiền cọc trước khi xác nhận, và MUST chọn được hủy hết hoặc giữ các đơn đó; yêu cầu từ bản CMS cũ không nêu lựa chọn thì giữ đơn như hiện nay.
- **FR-009**: Hệ thống MUST tự đóng đơn đã xác nhận mà không có lượt nhận phòng thành "khách không đến" sau 24 giờ kể từ giờ trả phòng. Đơn tự đóng MUST NOT tạo khoản chi, kể cả đơn cũ từ trước khi phát hành.
- **FR-010**: Khi đơn được chốt là khách không đến theo báo cáo của Chủ cơ sở, hệ thống MUST NOT hoàn tiền cho khách và MUST chia cọc 50/50 theo cùng cách tính của phí hủy muộn, tối đa một khoản chi cho mỗi đơn.
- **FR-011**: Khách hàng MUST NOT hủy được đơn đã quá giờ trả phòng.
- **FR-017**: Chủ cơ sở MUST chủ động báo khách không đến thì mới được chia cọc, chỉ cho đơn của cơ sở mình, trong 24 giờ sau giờ trả phòng. Người báo và thời điểm MUST được lưu.
- **FR-018**: Khách MUST có 24 giờ kể từ khi đơn chuyển sang khách không đến để báo đã đến; khoản chi MUST NOT được tạo trước khi hết hạn này hoặc trước kết luận của Quản trị viên.
- **FR-019**: Chỉ Quản trị viên MUST kết luận được tranh chấp, kèm ghi chú; kết luận MUST được lưu cùng người kết luận và báo cho cả hai bên.
- **FR-020**: Danh sách khoản chi MUST cho biết nguồn khoản chi và số đơn khách không đến do chính Chủ cơ sở báo, gồm cả báo cáo đã bị Quản trị viên bác, trên tổng số đơn đã kết thúc, và khách có phản hồi hay không; khoản có nguồn khách không đến MUST NOT nằm trong duyệt toàn bộ.
- **FR-021**: Quản trị viên MUST tìm được đơn theo mã đơn, trạng thái và bước tranh chấp, và MUST thấy số đơn đang tranh chấp chưa xử lý.
- **FR-012**: Hệ thống MUST tự hoàn tất đơn đã nhận phòng sau 24 giờ kể từ giờ trả phòng nếu Chủ cơ sở chưa xác nhận, và ghi giờ trả phòng là giờ đã đặt.
- **FR-013**: Đơn tự hoàn tất MUST cho phép khách đánh giá như đơn hoàn tất thông thường; đơn khách không đến MUST NOT cho phép đánh giá, trừ khi Quản trị viên kết luận khách đã ở.
- **FR-014**: Mỗi đơn MUST chỉ được đóng một lần, kể cả khi có nhiều máy chủ, khởi động lại hoặc thao tác tay cùng lúc.
- **FR-015**: Báo cáo MUST tính phần chia từ đơn khách không đến vào doanh thu Chủ cơ sở và phần còn lại vào doanh thu nền tảng, và MUST hiển thị số đơn khách không đến tách khỏi đơn đã hủy.
- **FR-016**: Số phòng đã bán trong báo cáo công suất MUST tính cả đơn khách không đến, vì phòng đã được giữ.

### Key Entities

- **Đơn đặt phòng**: có thêm trạng thái khách không đến với ba bước chờ khách phản hồi, tranh chấp, đã chốt; người báo, thời điểm báo, phản hồi của khách, kết luận của Quản trị viên; có thêm người hủy, vai trò người hủy và lý do hủy.
- **Yêu cầu hoàn cọc**: dùng lại như hiện có; đơn do Quản trị viên hủy bắt đầu ở trạng thái chờ khách cập nhật tài khoản.
- **Khoản chi cho Chủ cơ sở**: dùng lại như hiện có; có thêm nguồn là khách không đến, bên cạnh khách hủy muộn.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100% đơn đã trả cọc do Quản trị viên hủy có khoản hoàn đúng bằng tiền cọc đã nhận.
- **SC-002**: Không đơn nào còn ở trạng thái đã xác nhận hoặc đã nhận phòng quá 25 giờ sau giờ trả phòng khi hệ thống hoạt động bình thường.
- **SC-003**: Với mỗi đơn đã đóng, tiền hoàn cho khách cộng phần Chủ cơ sở cộng phần nền tảng bằng đúng tiền cọc đã nhận.
- **SC-004**: Trong mọi kịch bản thao tác đồng thời được kiểm thử, số đơn có hai khoản hoàn hoặc hai khoản chi bằng 0.
- **SC-006**: 100% khoản chi có nguồn khách không đến có người báo và chỉ được tạo sau khi khách đã có đủ 24 giờ phản hồi hoặc Quản trị viên đã kết luận.
- **SC-005**: Quản trị viên hủy một đơn trong dưới 1 phút thao tác.

## Assumptions

- Chủ cơ sở muốn hủy đơn thì liên hệ Quản trị viên qua kênh hỗ trợ hiện có (Zalo); đợt này không làm luồng gửi yêu cầu trong ứng dụng.
- Chủ cơ sở không bị phạt tiền khi Quản trị viên hủy đơn.
- Khách rời đi giữa chừng sau khi đã nhận phòng là tranh chấp, xử lý ngoài hệ thống.
- Chính sách hoàn tiền khi khách tự hủy trước giờ trả phòng không đổi.
- Khóa tài khoản Chủ cơ sở không tự hủy đơn; Quản trị viên khóa từng địa điểm để xử lý đơn.
- Web khách và ứng dụng cần có nút "tôi đã đến" trước khi Web CMS mở nút báo khách không đến; nếu không, khách không có chỗ phản hồi.
- Đợt này gồm phần máy chủ. Web CMS, Web khách và ứng dụng di động làm tiếp theo ở từng repo.
- Nối tiếp PR #6 và #7 (đã hợp nhất) và luồng chuyển tiền của 012.

## Decision log

| ID | Type | Content | Decision / Assumption | Status | Source | Impact |
|---|---|---|---|---|---|---|
| Q-01 | GAP | Ai hủy đơn khi lỗi không do khách? | Chỉ Quản trị viên, hoàn 100% | RESOLVED | Người dùng, 2026-12-22 | FR-001–FR-003 |
| Q-02 | GAP | Chia cọc khi khách không đến | 50/50 | RESOLVED | Người dùng, 2026-12-22 | FR-010 |
| Q-03 | GAP | Khi nào tự hoàn tất | 24 giờ sau giờ trả phòng | RESOLVED | Người dùng, 2026-12-22 | FR-012 |
| Q-04 | GAP | Đơn sắp tới khi khóa địa điểm | Quản trị viên chọn hủy hết và hoàn 100%, hoặc giữ đơn | RESOLVED | Người dùng, 2026-12-22 | FR-008 |
| Q-05 | GAP | Ngăn Chủ cơ sở lợi dụng "khách không đến", và sửa đơn ghi nhầm | Chủ cơ sở phải báo; khách có 24 giờ phản hồi; Quản trị viên phân xử | RESOLVED | Người dùng, 2026-12-22 | US-3, FR-009, FR-010, FR-017–FR-020 |
| Q-06 | GAP | Đơn cũ quá hạn trước khi phát hành | Đóng, không chia tiền | RESOLVED | Người dùng, 2026-12-22 | FR-010 |
| A-07 | GAP | Hạn để Chủ cơ sở báo khách không đến | 24 giờ sau giờ trả phòng, quá hạn thì tự đóng và không được chia | CONFIRMED (người dùng duyệt 2026-12-22) | US-3 | FR-009, FR-017 |
| A-08 | GAP | Chủ cơ sở nhờ hủy bằng cách nào? | Qua Zalo hỗ trợ, ngoài ứng dụng | CONFIRMED (người dùng duyệt 2026-12-22) | Assumptions | FR-001 |
| A-09 | GAP | Hủy khi đơn đã ghi nhận phòng | Chỉ Quản trị viên được hủy, để xử lý trường hợp Chủ cơ sở nhận phòng khống | CONFIRMED (người dùng duyệt 2026-12-22) | Soát độc lập | FR-002 |
| A-10 | GAP | Khoản khách không đến có nằm trong duyệt toàn bộ? | Không, phải xem riêng | CONFIRMED (người dùng duyệt 2026-12-22) | US-3 | FR-020 |
| A-11 | GAP | Khách bỏ lỡ hoặc bỏ qua thông báo nên Chủ cơ sở gian vẫn được chia | Chấp nhận rủi ro còn lại; Quản trị viên thấy tần suất và vẫn phải duyệt từng khoản | CONFIRMED (người dùng duyệt 2026-12-22) | Soát độc lập | FR-018, FR-020 |
| A-12 | GAP | Từ chối khoản hoàn của đơn do Quản trị viên hủy | Không cho phép, vì đã cam kết hoàn 100% | CONFIRMED (người dùng duyệt 2026-12-22) | Soát độc lập | FR-003, FR-004 |
| A-13 | GAP | Máy chủ dừng làm Chủ cơ sở mất hạn báo | Chấp nhận, xử lý ngoài hệ thống | CONFIRMED (người dùng duyệt 2026-12-22) | Soát độc lập | FR-017 |
| A-14 | GAP | Chủ cơ sở xui khách tự hủy tại quầy | Ngoài phạm vi; chính sách khách tự hủy không đổi trong đợt này | CONFIRMED (người dùng duyệt 2026-12-22) | Soát độc lập | Assumptions |
| A-15 | GAP | Chủ cơ sở ghi khống nhận phòng rồi trả phòng ngay, đơn đã hoàn tất nên không hủy được | Chấp nhận; Chủ cơ sở không được lợi gì, khách vẫn đánh giá được và liên hệ Quản trị viên | CONFIRMED (người dùng duyệt 2026-12-22) | Soát độc lập | FR-002 |
