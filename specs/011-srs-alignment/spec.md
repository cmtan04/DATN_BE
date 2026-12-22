# Feature Specification: Khớp nghiệp vụ với SRS và chi trả phí hủy cho Chủ cơ sở

**Feature Branch**: `011-srs-alignment`

**Created**: 2026-12-22

**Status**: Draft

**Input**: User description: "Sửa lệch SRS: UC-05.2/05.3 thiếu khung giờ nhận phòng và thông báo; UC-07.3 không sửa được địa chỉ; UC-08.1 sai doanh thu, thiếu số liệu theo thời gian; UC-10.4 thiếu email/push và trạng thái khi từ chối hoàn tiền (`be-datn`)"

## Clarifications

### Session 2026-12-22

- Q: Phần 85% được tính vào doanh thu của Chủ cơ sở từ lúc nào? → A: Khi trả phòng xong, theo ngày trả phòng thực tế.
- Q: Doanh thu của Quản trị viên có đổi sang tiền cọc đã nhận trừ tiền đã hoàn không? → A: Có.
- Q: Phần cọc không hoàn khi khách hủy muộn thuộc về ai? → A: Chia đôi 50/50 giữa nền tảng và Chủ cơ sở. Cần thông tin ngân hàng của Chủ cơ sở và một luồng chi trả an toàn khi thông tin đó thay đổi giữa chừng.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Nhận phòng đúng ngày và báo cho khách (UC-05.2) (Priority: P1)

Chủ cơ sở quét vé hoặc nhập mã đơn để nhận khách. Hệ thống chỉ chấp nhận khi thời điểm hiện tại nằm trong khung cho phép của đơn, ghi thời điểm thực tế và báo ngay cho Khách hàng.

**Why this priority**: Hiện nhận được phòng cho đơn của nhiều năm sau. Kết hợp với trả phòng, việc này cho phép đóng đơn khi khách chưa đến.

**Independent Test**: Nhận phòng cho các đơn hôm nay, ngày mai và đã hết giờ thuê, rồi kiểm tra kết quả cùng thông báo của khách.

**Acceptance Scenarios**:

1. **Given** đơn đã xác nhận có ngày nhận phòng là hôm nay, **When** Chủ cơ sở nhận phòng vào bất kỳ lúc nào từ 00:00 ngày đó và trước khi hết giờ thuê, **Then** đơn chuyển sang đã nhận phòng, lưu thời điểm thực tế và Khách hàng nhận thông báo trong ứng dụng cùng thông báo đẩy.
2. **Given** ngày nhận phòng là ngày mai hoặc xa hơn, **When** nhận phòng, **Then** hệ thống từ chối, nêu ngày sớm nhất được nhận, và đơn không đổi.
3. **Given** giờ thuê đã kết thúc, **When** nhận phòng, **Then** hệ thống từ chối và nêu thời điểm đã hết hạn.
4. **Given** đơn đã nhận phòng, đã hoàn tất hoặc đã hủy, **When** nhận phòng lại, **Then** hệ thống từ chối kèm thời điểm xử lý trước đó.

---

### User Story 2 - Báo hoàn tất và mời đánh giá khi trả phòng (UC-05.3) (Priority: P2)

Khi Chủ cơ sở xác nhận trả phòng, Khách hàng nhận thông báo hoàn tất kèm lời mời đánh giá.

**Why this priority**: Đơn vẫn đóng đúng, nhưng khách không biết mình đã có thể đánh giá.

**Independent Test**: Trả phòng cho đơn đã nhận phòng và kiểm tra thông báo của khách.

**Acceptance Scenarios**:

1. **Given** đơn đã nhận phòng, **When** Chủ cơ sở xác nhận trả phòng, **Then** đơn hoàn tất, lưu thời điểm và Khách hàng nhận đúng một thông báo có lời mời đánh giá.
2. **Given** đơn chưa nhận phòng, đã hoàn tất hoặc đã hủy, **When** xác nhận trả phòng, **Then** hệ thống từ chối và không gửi thông báo.

---

### User Story 3 - Doanh thu và tỷ lệ lấp đầy đúng (UC-08.1) (Priority: P1)

Chủ cơ sở xem doanh thu của mình, số đơn theo từng trạng thái và tỷ lệ lấp đầy trong kỳ, kèm chuỗi số liệu để vẽ biểu đồ. Khách trả cọc 15% trực tuyến cho nền tảng (Quản trị viên); 85% còn lại khách trả trực tiếp cho Chủ cơ sở và là doanh thu của Chủ cơ sở.

**Why this priority**: Con số hiện tại tính cả phần cọc không thuộc về Chủ cơ sở, và tỷ lệ lấp đầy không phụ thuộc vào kỳ đang xem.

**Independent Test**: Tạo bộ đơn có tổng tiền, tiền cọc và trạng thái biết trước, rồi so doanh thu, số đơn, tỷ lệ lấp đầy và từng điểm trên chuỗi với kết quả tính tay.

**Acceptance Scenarios**:

1. **Given** một đơn 1.000.000đ có cọc 150.000đ đã trả phòng trong kỳ, **When** Chủ cơ sở xem thống kê, **Then** doanh thu tăng đúng 850.000đ.
2. **Given** đơn đã hủy hoặc chưa trả phòng, **When** xem thống kê, **Then** đơn không cộng vào doanh thu nhưng có mặt trong số đơn theo trạng thái.
3. **Given** cơ sở có 2 phòng và một đơn 1 phòng trong 3 đêm, **When** xem kỳ 10 ngày chứa trọn đơn đó, **Then** tỷ lệ lấp đầy là 15%.
4. **Given** kỳ bất kỳ và bộ lọc địa điểm, **When** xem thống kê, **Then** chuỗi số liệu phủ liên tục cả kỳ, mốc không có dữ liệu bằng 0, và tổng của chuỗi bằng doanh thu tổng.
5. **Given** kỳ không có đơn, **When** xem thống kê, **Then** mọi chỉ số bằng 0.

---

### User Story 4 - Khách biết rõ kết quả hoàn tiền (UC-10.4) (Priority: P1)

Khi Quản trị viên hoàn tất hoặc từ chối yêu cầu hoàn tiền, Khách hàng được báo qua ứng dụng, email và thông báo đẩy. Khi bị từ chối, khách thấy rõ "đã từ chối hoàn tiền", lý do và cách liên hệ Quản trị viên.

**Why this priority**: Việc này liên quan trực tiếp đến tiền của khách. Hiện giao dịch bị từ chối đứng mãi ở "chờ hoàn tiền".

**Independent Test**: Hoàn tất một yêu cầu và từ chối một yêu cầu khác, rồi kiểm tra trạng thái, lịch sử đơn và ba kênh thông báo.

**Acceptance Scenarios**:

1. **Given** yêu cầu đang chờ duyệt, **When** Quản trị viên xác nhận đã hoàn tiền, **Then** yêu cầu hoàn tất, giao dịch là đã hoàn tiền và khách nhận thông báo trên cả ba kênh.
2. **Given** yêu cầu đang chờ duyệt, **When** Quản trị viên từ chối kèm lý do, **Then** giao dịch không còn ở trạng thái chờ hoàn tiền, khách nhận lý do và thông tin liên hệ trên ứng dụng và email.
3. **Given** yêu cầu đang chờ duyệt, **When** Quản trị viên từ chối mà không nhập lý do, **Then** hệ thống không cho phép.
4. **Given** yêu cầu đã bị từ chối, **When** khách mở lịch sử đặt phòng, **Then** khách thấy trạng thái từ chối, lý do và thông tin liên hệ.
5. **Given** email hoặc thông báo đẩy gửi lỗi, **When** Quản trị viên xử lý yêu cầu, **Then** kết quả xử lý vẫn được giữ.

---

### User Story 5 - Sửa địa chỉ và số phòng của địa điểm (UC-07.3) (Priority: P2)

Chủ cơ sở sửa được địa chỉ, tọa độ và các thông tin khác của địa điểm. Khi giảm số phòng, hệ thống chỉ chặn nếu số mới thấp hơn số phòng cần cùng lúc.

**Why this priority**: Địa chỉ nhập sai hiện không sửa được. Quy tắc giảm phòng hiện cộng dồn mọi đơn tương lai nên chặn nhầm.

**Independent Test**: Sửa địa chỉ rồi tìm kiếm theo địa chỉ mới; giảm số phòng khi có các đơn khác ngày nhau và khi có các đơn trùng ngày.

**Acceptance Scenarios**:

1. **Given** Chủ cơ sở sở hữu địa điểm, **When** lưu địa chỉ và tọa độ mới, **Then** chi tiết địa điểm, tìm kiếm theo từ khóa và theo bản đồ đều dùng vị trí mới.
2. **Given** hai đơn 1 phòng ở hai ngày khác nhau, **When** giảm từ 2 xuống 1 phòng, **Then** hệ thống cho phép.
3. **Given** hai đơn 1 phòng trùng thời gian, **When** giảm từ 2 xuống 1 phòng, **Then** hệ thống từ chối và nêu số phòng tối thiểu là 2.
4. **Given** một phần thông tin gửi lên không hợp lệ, **When** lưu, **Then** không thay đổi nào được áp dụng.
5. **Given** người dùng không sở hữu địa điểm, **When** lưu, **Then** hệ thống từ chối.

---

### User Story 6 - Chủ cơ sở khai báo tài khoản nhận tiền (Priority: P2)

Chủ cơ sở khai báo và thay đổi tài khoản ngân hàng nhận phần phí hủy của mình.

**Why this priority**: Không có tài khoản thì không chi trả được. Đây cũng là điểm kẻ xấu nhắm tới khi chiếm được phiên đăng nhập.

**Independent Test**: Khai báo, thay đổi, nhập sai mật khẩu, rồi kiểm tra dữ liệu lưu, dữ liệu hiển thị và email cảnh báo.

**Acceptance Scenarios**:

1. **Given** Chủ cơ sở nhập đúng mật khẩu và thông tin hợp lệ, **When** lưu, **Then** tài khoản mới có hiệu lực cho các khoản chưa bắt đầu chuyển, và Chủ cơ sở nhận email báo thay đổi.
2. **Given** mật khẩu sai, **When** lưu, **Then** hệ thống từ chối và giữ tài khoản cũ.
3. **Given** có khoản đang được chuyển, **When** Chủ cơ sở đổi tài khoản, **Then** thay đổi được lưu, khoản đang chuyển vẫn giữ tài khoản cũ, Chủ cơ sở được báo rõ điều đó và Quản trị viên đang chuyển được cảnh báo.

---

### User Story 7 - Quản trị viên chi trả phí hủy (Priority: P2)

Khi khách hủy muộn, nửa phí hủy trở thành khoản phải trả cho Chủ cơ sở. Quản trị viên nhận xử lý, chuyển khoản ngoài hệ thống, rồi xác nhận.

**Why this priority**: Tiền chuyển ngoài hệ thống nên không thể hoàn tác. Hai rủi ro phải chặn là chuyển nhầm tài khoản và chuyển hai lần.

**Independent Test**: Hủy một đơn trong khoảng 24–72 giờ và một đơn dưới 24 giờ, rồi đi hết luồng nhận xử lý, đổi tài khoản giữa chừng, trả lại và xác nhận, với hai Quản trị viên thao tác đồng thời.

**Acceptance Scenarios**:

1. **Given** cọc 150.000đ, **When** khách hủy trước 30 giờ, **Then** khách được hoàn 75.000đ, Chủ cơ sở có khoản phải trả 37.500đ, nền tảng giữ 37.500đ.
2. **Given** cọc 150.000đ, **When** khách hủy trước 10 giờ, **Then** khách được hoàn 0đ, Chủ cơ sở có khoản phải trả 75.000đ, nền tảng giữ 75.000đ.
3. **Given** khoản đang chờ, **When** Quản trị viên bấm bắt đầu chuyển, **Then** hệ thống chốt tài khoản tại thời điểm đó vào khoản chi và chỉ người này được xử lý tiếp.
4. **Given** hai Quản trị viên bấm bắt đầu cùng lúc, **When** hệ thống xử lý, **Then** đúng một người thành công, người còn lại thấy khoản đã có người xử lý.
5. **Given** khoản đang chuyển và Chủ cơ sở vừa đổi tài khoản, **When** Quản trị viên đã chuyển và xác nhận, **Then** khoản hoàn tất và lưu đúng tài khoản đã nhận tiền là tài khoản cũ.
6. **Given** khoản đang chuyển và Chủ cơ sở vừa đổi tài khoản, **When** Quản trị viên chưa chuyển và trả khoản về hàng chờ, **Then** lần bắt đầu kế tiếp dùng tài khoản mới.
7. **Given** khoản từng được bắt đầu rồi trả lại, **When** Quản trị viên khác mở khoản, **Then** họ thấy lần trước ai xử lý, theo tài khoản nào và lý do trả lại.
8. **Given** khoản đã trả lại rồi bắt đầu lại, **When** một màn hình cũ gửi xác nhận của lần trước, **Then** hệ thống từ chối.
9. **Given** Chủ cơ sở chưa có tài khoản, **When** Quản trị viên bấm bắt đầu, **Then** hệ thống từ chối và khoản vẫn chờ.
10. **Given** khoản đã hoàn tất, **When** xác nhận với mã khác hoặc bắt đầu lại, **Then** hệ thống từ chối.

### Edge Cases

- Đơn thuê theo giờ qua nửa đêm: khung nhận phòng tính từ 00:00 của ngày bắt đầu đến giờ kết thúc.
- Đơn thuê theo đêm: giờ thuê kết thúc lúc 12:00 ngày trả phòng nếu đơn không lưu giờ cụ thể.
- Hai người cùng nhận hoặc trả phòng một đơn: chỉ một lần thành công và khách nhận một thông báo.
- Khách ở quá giờ: trả phòng vẫn được phép, vì SRS không giới hạn thời điểm trả phòng.
- Địa chỉ mới thiếu trường: hệ thống từ chối. Địa chỉ không đổi nhưng gửi thiếu trường: hệ thống giữ nguyên địa chỉ và lưu các thay đổi khác.
- Gõ nhầm mã giao dịch sau khi đã xác nhận: sửa trực tiếp trong cơ sở dữ liệu theo hướng dẫn vận hành; chưa có chức năng sửa.
- Tiền cọc dùng để tính là số đã thực thanh toán; không có thì dùng số đã báo khi đặt, sau cùng mới là 15% tổng tiền.
- Đơn vắt qua ranh giới kỳ: tỷ lệ lấp đầy chỉ tính các ngày nằm trong kỳ.
- Nhiều đơn thuê theo giờ dùng chung một phòng trong ngày: số phòng bận không vượt quá số phòng của địa điểm.
- Ngày bắt đầu sau ngày kết thúc, hoặc kỳ dài quá một năm: hệ thống từ chối.
- Giảm số phòng đúng lúc có khách đang đặt: số phòng không được thấp hơn số đã giữ.
- Phí hủy lẻ đồng: Chủ cơ sở nhận phần làm tròn xuống, nền tảng nhận phần còn lại, tổng luôn bằng phí hủy.
- Yêu cầu hoàn tiền của khách bị từ chối: khoản phải trả cho Chủ cơ sở không đổi, vì chỉ tính trên phí hủy.
- Quản trị viên bắt đầu rồi bỏ dở: khoản không tự quay lại hàng chờ, vì có thể tiền đã chuyển. Chỉ người đó được trả lại; người khác chỉ được làm khi tài khoản của người đó đã bị khóa.
- Ngân hàng trả tiền về sau khi đã xác nhận: xử lý ngoài hệ thống.
- Tài khoản Chủ cơ sở bị khóa: khoản phải trả vẫn còn và vẫn chi trả được.
- Khách không đến mà không hủy: không phát sinh phí hủy nên không có khoản chi trả.
- Chưa cấu hình thông tin liên hệ: khách vẫn thấy trạng thái và lý do; phần liên hệ được bỏ trống.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Hệ thống MUST chỉ cho nhận phòng từ 00:00 (giờ Việt Nam) của ngày nhận phòng đến trước khi giờ thuê kết thúc.
- **FR-002**: Khi từ chối nhận phòng vì sai thời gian, hệ thống MUST nêu khung thời gian được phép.
- **FR-003**: Khi từ chối vì đơn đã được xử lý, hệ thống MUST nêu thời điểm xử lý trước đó.
- **FR-004**: Hệ thống MUST gửi cho Khách hàng thông báo trong ứng dụng và thông báo đẩy khi nhận phòng thành công.
- **FR-005**: Hệ thống MUST gửi cho Khách hàng thông báo hoàn tất kèm lời mời đánh giá khi trả phòng thành công.
- **FR-006**: Doanh thu của Chủ cơ sở MUST bằng tổng của (a) tổng tiền đơn trừ tiền cọc trên các đơn đã hoàn tất, ghi vào ngày trả phòng, và (b) phần phí hủy được chia, ghi vào ngày hủy. Hai phần MUST được trả riêng.
- **FR-007**: Hệ thống MUST trả số đơn theo từng trạng thái trong kỳ.
- **FR-008**: Tỷ lệ lấp đầy MUST bằng số phòng-ngày đã đặt chia cho số phòng-ngày có thể bán trong kỳ, tính trên các đơn đã xác nhận, đã nhận phòng và đã hoàn tất.
- **FR-009**: Hệ thống MUST trả chuỗi doanh thu và tỷ lệ lấp đầy liên tục theo thời gian cho kỳ và địa điểm đã chọn.
- **FR-010**: Bảng tổng quan, báo cáo và tệp xuất của Chủ cơ sở MUST dùng cùng một cách tính doanh thu.
- **FR-011**: Doanh thu của Quản trị viên MUST bằng tổng tiền cọc đã nhận trừ tiền đã hoàn và trừ phần phí hủy chia cho Chủ cơ sở, trên cả bảng tổng quan, báo cáo và tệp xuất.
- **FR-012**: Khi hoàn tất hoặc từ chối hoàn tiền, hệ thống MUST báo cho Khách hàng trong ứng dụng, qua email và qua thông báo đẩy.
- **FR-013**: Quản trị viên MUST nhập lý do khi từ chối hoàn tiền.
- **FR-014**: Khi yêu cầu bị từ chối, giao dịch MUST rời trạng thái chờ hoàn tiền, trở về đã thanh toán, và yêu cầu hoàn tiền giữ trạng thái bị từ chối.
- **FR-015**: Lịch sử đặt phòng của khách MUST có lý do từ chối và thông tin liên hệ Zalo của Quản trị viên do người vận hành cấu hình.
- **FR-016**: Lỗi gửi email hoặc thông báo đẩy MUST NOT làm hỏng thao tác nghiệp vụ.
- **FR-017**: Chủ cơ sở MUST sửa được địa chỉ và tọa độ của địa điểm mình sở hữu, và tìm kiếm MUST dùng dữ liệu mới.
- **FR-030**: Danh sách địa điểm của Chủ cơ sở MUST trả đủ các trường mà màn hình sửa gửi lại (số phòng, giá giờ, giá đêm, số giờ tối thiểu, thời gian đệm, đủ sáu trường địa chỉ), để sửa một trường không làm mất trường khác.
- **FR-018**: Hệ thống MUST từ chối giảm số phòng xuống dưới số phòng được đặt cùng lúc cao nhất từ hiện tại trở đi, và nêu số tối thiểu.
- **FR-019**: Một lần cập nhật địa điểm MUST được áp dụng trọn vẹn hoặc không áp dụng gì.
- **FR-020**: Khi khách hủy đơn có phí hủy, hệ thống MUST chia đôi phí hủy và tạo đúng một khoản phải trả cho Chủ cơ sở, cùng lúc với việc hủy đơn.
- **FR-021**: Chủ cơ sở MUST xem và thay đổi được tài khoản nhận tiền; mỗi lần thay đổi MUST xác nhận lại mật khẩu và gửi email cảnh báo.
- **FR-022**: Khoản phải trả MUST đi theo ba trạng thái: chờ chuyển, đang chuyển, đã chuyển. Chỉ được quay từ đang chuyển về chờ chuyển, kèm lý do.
- **FR-023**: Khi bắt đầu chuyển, hệ thống MUST chốt một bản sao trọn vẹn của tài khoản nhận tiền; thay đổi sau đó MUST NOT làm đổi bản sao này.
- **FR-024**: Mỗi khoản MUST chỉ có một Quản trị viên xử lý tại một thời điểm, và chỉ người đó được xác nhận hoặc trả lại, trừ khi tài khoản của người đó không còn hoạt động.
- **FR-025**: Xác nhận và trả lại MUST khớp với đúng lần bắt đầu hiện tại; yêu cầu từ lần trước MUST bị từ chối.
- **FR-026**: Xác nhận đã chuyển MUST kèm mã giao dịch ngân hàng, và một mã MUST NOT dùng cho hai khoản.
- **FR-031**: Hệ thống MUST lưu toàn bộ lịch sử các lần bắt đầu và trả lại của mỗi khoản: ai, lúc nào, tài khoản nào, lý do. Lịch sử MUST hiện trước khi bắt đầu lại.
- **FR-032**: Trả khoản về hàng chờ MUST kèm xác nhận tường minh rằng tiền chưa được chuyển.
- **FR-033**: Gửi lại yêu cầu bắt đầu hoặc xác nhận do mất phản hồi MUST cho cùng kết quả, không báo lỗi giả.
- **FR-027**: Khi tài khoản đổi lúc có khoản đang chuyển, hệ thống MUST cảnh báo Quản trị viên đang xử lý và cho Chủ cơ sở biết khoản đó vẫn theo tài khoản cũ.
- **FR-028**: Chủ cơ sở MUST xem được các khoản của mình và được báo khi có khoản mới và khi khoản đã chuyển.
- **FR-029**: Số tài khoản MUST được che, chỉ hiện 4 số cuối, trừ Quản trị viên đang giữ khoản, người tiếp quản khi người giữ không còn hoạt động, và mọi Quản trị viên khi xem lại khoản đã chuyển. Số đầy đủ MUST NOT xuất hiện trong thông báo, email hoặc nhật ký.

### Key Entities

- **Đơn đặt phòng**: khung thời gian, tổng tiền, tiền cọc, trạng thái, thời điểm nhận và trả phòng.
- **Giao dịch cọc**: khoản 15% khách trả cho nền tảng.
- **Yêu cầu hoàn tiền**: số tiền hoàn, trạng thái, lý do từ chối, người và thời điểm xử lý.
- **Địa điểm và địa chỉ**: số phòng, địa chỉ đầy đủ, tỉnh, quận, quốc gia, tọa độ.
- **Tài khoản nhận tiền**: ngân hàng, số tài khoản, tên chủ tài khoản; mỗi Chủ cơ sở có tối đa một.
- **Khoản chi trả**: đơn liên quan, Chủ cơ sở, số tiền, trạng thái, bản sao tài khoản, lần bắt đầu, người xử lý, mã giao dịch.
- **Thông báo**: nhận phòng, hoàn tất, kết quả hoàn tiền, chi trả.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100% lượt nhận phòng ngoài khung thời gian bị từ chối và không làm đổi đơn.
- **SC-002**: Mỗi lượt nhận phòng, trả phòng hoặc xử lý hoàn tiền thành công tạo đúng một thông báo trong ứng dụng cho khách.
- **SC-003**: Doanh thu, số đơn và tỷ lệ lấp đầy khớp 100% với kết quả tính tay trên bộ dữ liệu mẫu, và tổng chuỗi bằng số tổng.
- **SC-004**: Không còn giao dịch nào ở trạng thái chờ hoàn tiền sau khi yêu cầu đã được xử lý.
- **SC-005**: Địa điểm vừa đổi địa chỉ xuất hiện trong kết quả tìm kiếm theo địa chỉ mới ở lần tìm kế tiếp.
- **SC-006**: Với 20 Quản trị viên khác nhau cùng bắt đầu một khoản, đúng một người thành công. Một người bấm lặp nhiều lần chỉ tạo một lần bắt đầu.
- **SC-007**: Trong mọi thứ tự xen kẽ giữa đổi tài khoản và bắt đầu chuyển, bản sao luôn trùng hoàn toàn với tài khoản cũ hoặc tài khoản mới, không bao giờ lẫn hai bên.
- **SC-008**: Với mọi đơn hủy, tiền hoàn cho khách + phần Chủ cơ sở + phần nền tảng = tiền cọc.

## Assumptions

- Phạm vi là `be-datn`. Hiển thị trên CMS, web và mobile là việc riêng của từng repo.
- Các lựa chọn tuần, tháng, quý, năm được giao diện đổi thành ngày bắt đầu và kết thúc.
- Tiền PayOS đến muộn, trùng hoặc sai số chưa gắn vào đơn nên không tính vào doanh thu; Quản trị viên đối soát riêng.
- Đơn hủy trước khi triển khai không được tạo khoản chi trả ngược về trước.
- Mỗi khoản chi trả ứng với một đơn; chưa gộp nhiều đơn vào một lần chuyển.
- Chuyển khoản do Quản trị viên tự làm ở ngân hàng; hệ thống không gọi dịch vụ chi hộ.
- Khách bị từ chối hoàn tiền không gửi lại yêu cầu trên hệ thống mà liên hệ Quản trị viên.
- Bổ sung cột chi tiết cho tệp xuất (UC-08.3) và biểu đồ của Quản trị viên (UC-08.2) nằm ngoài phạm vi.

## Decision log

| ID | Type | Content | Decision / Assumption | Status | Source | Impact |
|---|---|---|---|---|---|---|
| Q-01 | GAP | Cho nhận phòng từ lúc nào? | Cả ngày nhận phòng, đến hết giờ thuê | RESOLVED | Người dùng, 2026-12-22 | FR-001, US-1 |
| C-02 | CONFLICT | SRS UC-08.1 tính doanh thu từ giao dịch đã thanh toán trừ hoàn; người dùng xác định cọc 15% thuộc Quản trị viên, 85% thuộc Chủ cơ sở | Theo người dùng: doanh thu Chủ cơ sở = tổng tiền − tiền cọc | CONFIRMED | Người dùng, 2026-12-22 | FR-006, US-3 |
| Q-03 | GAP | Khách thấy gì khi bị từ chối hoàn tiền? | Trạng thái từ chối, lý do và cách liên hệ Quản trị viên | RESOLVED | Người dùng, 2026-12-22 | FR-012–FR-015, US-4 |
| Q-04 | GAP | Ghi nhận 85% ở thời điểm nào? | Khi trả phòng xong | RESOLVED | Người dùng, 2026-12-22 | US-3 |
| Q-05 | GAP | Doanh thu Quản trị viên có tính theo tiền cọc? | Có: cọc đã nhận trừ tiền đã hoàn | RESOLVED | Người dùng, 2026-12-22 | US-3 |
| A-06 | MISSING | Thông tin liên hệ Zalo | Người vận hành điền vào cấu hình `SUPPORT_ZALO`; chưa điền thì bỏ trống | ASSUMED | FR-015 | US-4 |
| Q-10 | GAP | Phần cọc không hoàn khi khách hủy muộn thuộc về ai? | Chia 50/50 giữa nền tảng và Chủ cơ sở | RESOLVED | Người dùng, 2026-12-22 | FR-006, FR-011, FR-020–FR-029, US-6, US-7 |
| A-07 | GAP | Trạng thái giao dịch sau khi từ chối | Trở về đã thanh toán, như trường hợp hủy muộn hoàn 0% ở UC-04 | ASSUMED | UC-04 Q-03 | FR-014 |
| A-08 | GAP | Cách tính tỷ lệ lấp đầy | Theo phòng-ngày; đơn theo giờ tính là bận ngày bắt đầu; tối đa bằng số phòng | ASSUMED | FR-008 | US-3 |
| A-09 | GAP | Không chọn kỳ | Tháng hiện tại | ASSUMED | FR-009 | US-3 |
| A-11 | GAP | Ai được gỡ khoản đang chuyển bị bỏ dở? | Chỉ người đang xử lý; người khác chỉ khi tài khoản người đó đã khóa. Không tự hết hạn | ASSUMED | FR-024 | US-7 |
| A-12 | GAP | Đơn hủy trước khi triển khai | Không tạo khoản chi trả | ASSUMED | FR-020 | US-7 |
| C-13 | CONFLICT | SRS không có luồng chi trả cho Chủ cơ sở | Bổ sung theo yêu cầu người dùng; quyển đồ án cần cập nhật | CONFIRMED | Người dùng, 2026-12-22 | US-6, US-7 |
| A-14 | GAP | Khi từ chối hoàn tiền, khoản không hoàn đó thuộc về ai? | Tạm nằm ở nền tảng và tính vào doanh thu nền tảng, cho đến khi khách liên hệ; phần của Chủ cơ sở không đổi | ASSUMED | FR-011, FR-014 | US-4, US-3 |
