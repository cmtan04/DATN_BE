# Feature Specification: Bổ sung phần backend còn thiếu cho giao diện CMS và mobile hiện tại

**Feature Branch**: `014-cms-ui-gaps`

**Created**: 2026-12-23

**Status**: Draft

**Input**: User description: "Bổ sung backend cho UI hiện tại: quản lý tiện ích, bật/tắt loại hình, dữ liệu và tìm kiếm hoàn tiền, lọc trạng thái địa điểm, sắp xếp người dùng, số lượt đánh giá"

## Clarifications

### Session 2026-12-23

- Q: Khi Quản trị viên tắt một loại hình hoặc tiện ích, các địa điểm đang dùng mục đó thay đổi thế nào với khách? → A: Tiện ích đã tắt biến mất khỏi trang chi tiết và bộ lọc tìm kiếm; địa điểm vẫn hiển thị. Loại hình đã tắt không ảnh hưởng tới địa điểm đang dùng.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Quản trị viên quản lý danh mục tiện ích và loại hình (Priority: P1)

Quản trị viên sửa tên, đổi biểu tượng, bật/tắt hoặc xóa một tiện ích; bật/tắt một loại hình không gian.

**Why this priority**: SRS FR-10.1 yêu cầu quản lý danh mục loại hình và tiện ích. Các nút này đã có trên Web CMS nhưng thao tác lỗi, hoặc báo thành công mà không lưu gì.

**Independent Test**: Tạo, sửa, tắt, bật, xóa một tiện ích và tắt, bật một loại hình; tải lại danh sách sau mỗi bước.

**Acceptance Scenarios**:

1. **Given** một tiện ích, **When** Quản trị viên đổi tên hoặc biểu tượng, **Then** danh sách trả giá trị mới.
2. **Given** tên mới trùng tiện ích khác (không phân biệt hoa thường, khoảng trắng hai đầu), **When** lưu, **Then** hệ thống từ chối và không đổi gì. Tạo mới với tên đã có cũng bị từ chối.
3. **Given** tiện ích hoặc loại hình đang bật, **When** Quản trị viên tắt rồi tải lại, **Then** mục đó vẫn có trong danh sách và được đánh dấu đã tắt.
4. **Given** loại hình hoặc tiện ích đã tắt, **When** Chủ cơ sở chọn nó cho địa điểm mới, hoặc thêm vào địa điểm chưa dùng nó, **Then** hệ thống từ chối.
5. **Given** địa điểm đang dùng tiện ích vừa bị tắt, **When** khách xem chi tiết hoặc lọc theo tiện ích đó, **Then** chi tiết không còn tiện ích này và lọc theo nó không ra địa điểm nào; địa điểm vẫn hiển thị và nhận đặt. Bật lại thì trở về như cũ.
6. **Given** địa điểm thuộc loại hình vừa bị tắt, **When** khách xem, tìm hoặc đặt, **Then** không có gì thay đổi.
7. **Given** tiện ích đang được ít nhất một địa điểm dùng, **When** Quản trị viên xóa, **Then** hệ thống từ chối; chưa ai dùng thì xóa được.
8. **Given** người gọi không phải Quản trị viên trên Web CMS, **When** sửa hoặc xóa tiện ích, **Then** hệ thống từ chối.

---

### User Story 2 - Quản trị viên tìm và đối chiếu khoản hoàn tiền (Priority: P1)

Quản trị viên tìm một khoản hoàn trong toàn bộ dữ liệu và thấy địa điểm, thời điểm hủy, giờ nhận phòng để kiểm tra mức hoàn.

**Why this priority**: Màn hoàn tiền chỉ tìm trong 10 khoản mới nhất, nên có thể bỏ sót tiền phải trả cho khách. Cột địa điểm và thời gian hủy đang trống.

**Independent Test**: Tạo hơn 10 khoản hoàn, tìm khoản cũ nhất theo mã đơn, tên khách và địa điểm, rồi sắp theo số tiền.

**Acceptance Scenarios**:

1. **Given** hơn 10 khoản hoàn, **When** tìm theo mã đơn, tên hoặc email khách, tên địa điểm, ngân hàng hay số tài khoản, **Then** kết quả lấy từ toàn bộ dữ liệu và tổng số khớp với kết quả.
2. **Given** danh sách khoản hoàn, **When** sắp theo ngày hoặc số tiền, tăng hoặc giảm, **Then** thứ tự đúng trên mọi trang, không lặp hoặc sót dòng.
3. **Given** một khoản hoàn, **When** xem danh sách, **Then** thấy tên địa điểm, thời điểm hủy và giờ nhận phòng, và giờ nhận phòng là mốc đã dùng để tính mức hoàn.
4. **Given** từ khóa và trạng thái cùng lúc, **When** lọc, **Then** cả hai điều kiện đều áp dụng.
5. **Given** khoản hoàn cũ thiếu thời điểm hủy, **When** xem, **Then** trường đó trống và các dòng khác vẫn hiển thị.

---

### User Story 3 - Lọc địa điểm theo trạng thái (Priority: P2)

Quản trị viên và Chủ cơ sở lọc danh sách địa điểm theo đang hoạt động, tạm ngưng, bị khóa.

**Why this priority**: Bộ lọc đang có trên giao diện nhưng không có tác dụng, dễ làm người dùng hiểu sai. Không ảnh hưởng tới tiền.

**Independent Test**: Tạo ba địa điểm ở ba trạng thái và lọc lần lượt ở cả hai vai trò.

**Acceptance Scenarios**:

1. **Given** địa điểm ở cả ba trạng thái, **When** lọc một trạng thái, **Then** chỉ địa điểm có trạng thái đó xuất hiện và tổng số khớp.
2. **Given** địa điểm vừa bị khóa vừa không hoạt động, **When** lọc "bị khóa", **Then** có trong kết quả; lọc "tạm ngưng" thì không.
3. **Given** Chủ cơ sở, **When** lọc, **Then** chỉ thấy địa điểm của mình.
4. **Given** khách xem danh sách công khai, **When** gửi điều kiện trạng thái, **Then** vẫn chỉ thấy địa điểm đang hoạt động.
5. **Given** danh sách của Quản trị viên, **When** xem một địa điểm, **Then** thấy ngày tạo, giá theo giờ, giá theo đêm, quận và tỉnh.

---

### User Story 4 - Sắp xếp người dùng theo ngày tham gia (Priority: P3)

**Why this priority**: Lựa chọn "cũ nhất" có trên giao diện nhưng danh sách luôn theo mới nhất.

**Independent Test**: Sắp cũ nhất và mới nhất rồi so thứ tự hai danh sách.

**Acceptance Scenarios**:

1. **Given** nhiều người dùng, **When** chọn cũ nhất, **Then** danh sách theo ngày tham gia tăng dần trên mọi trang; không chọn thì mới nhất trước như hiện nay.

---

### User Story 5 - Khách thấy số lượt đánh giá (Priority: P3)

**Why this priority**: Ứng dụng mobile đã có chỗ hiển thị số lượt đánh giá nhưng chưa có dữ liệu.

**Independent Test**: Thêm, ẩn và hiện lại đánh giá của một địa điểm rồi xem con số ở danh sách, chi tiết và địa điểm liên quan.

**Acceptance Scenarios**:

1. **Given** địa điểm có 3 đánh giá, 1 bị ẩn, **When** xem danh sách, chi tiết hoặc địa điểm liên quan, **Then** số lượt là 2.
2. **Given** địa điểm chưa có đánh giá, **When** xem, **Then** số lượt là 0.

### Edge Cases

- Chủ cơ sở sửa địa điểm đang dùng loại hình hoặc tiện ích đã tắt mà không đổi mục đó: vẫn lưu được. Tiện ích đã tắt mà yêu cầu không nhắc tới thì liên kết được giữ, vì Chủ cơ sở không nhìn thấy nó.
- Hai Quản trị viên cùng đổi hai tiện ích sang một tên: chỉ một người thành công.
- Xóa tiện ích đúng lúc Chủ cơ sở gắn nó vào địa điểm: không để lại liên kết tới tiện ích không tồn tại.
- Từ khóa chứa `%` hoặc `_`: tìm đúng ký tự đó, không coi là ký tự đại diện.
- Yêu cầu sửa tiện ích không có trường nào, hoặc tên để trống: từ chối.
- Tiện ích và loại hình có từ trước: mặc định đang bật.
- Tiện ích có từ trước chưa có biểu tượng: vẫn hiển thị được, giao diện dùng biểu tượng mặc định.
- Trạng thái lọc không hợp lệ, ví dụ "chờ duyệt": từ chối, vì địa điểm không có trạng thái này.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Chỉ Quản trị viên trên Web CMS MUST sửa, bật/tắt và xóa được tiện ích; Chủ cơ sở và khách MUST NOT làm được.
- **FR-002**: Tên tiện ích MUST không trùng, không phân biệt hoa thường và khoảng trắng hai đầu, dài tối đa 50 ký tự.
- **FR-003**: Tiện ích MUST lưu được biểu tượng do Quản trị viên chọn, cả khi tạo và khi sửa.
- **FR-004**: Tiện ích và loại hình MUST có trạng thái bật/tắt được lưu lại; dữ liệu cũ mặc định đang bật.
- **FR-005**: Danh sách tiện ích và loại hình MUST trả cả mục đã tắt kèm trạng thái.
- **FR-006**: Hệ thống MUST từ chối gắn mục đã tắt vào địa điểm mới hoặc địa điểm chưa dùng nó, và MUST cho lưu địa điểm đang dùng sẵn mục đó.
- **FR-007**: Hệ thống MUST từ chối xóa tiện ích đang được địa điểm dùng.
- **FR-008**: Tiện ích đã tắt MUST NOT xuất hiện ở chi tiết địa điểm và MUST NOT khớp bộ lọc tìm kiếm; bật lại MUST khôi phục như cũ, kể cả khi Chủ cơ sở đã sửa địa điểm trong lúc tiện ích bị tắt. Tắt loại hình MUST NOT thay đổi địa điểm đang dùng.
- **FR-009**: Danh sách khoản hoàn MUST tìm theo mã đơn, tên và email khách, tên địa điểm, tên ngân hàng và số tài khoản trên toàn bộ dữ liệu, kết hợp được với bộ lọc trạng thái.
- **FR-010**: Danh sách khoản hoàn MUST sắp được theo ngày hoặc số tiền, hai chiều, với thứ tự cố định khi giá trị bằng nhau.
- **FR-011**: Mỗi khoản hoàn MUST có tên địa điểm, thời điểm hủy và giờ nhận phòng; giờ nhận phòng MUST trùng mốc dùng để tính mức hoàn.
- **FR-012**: Quản trị viên và Chủ cơ sở MUST lọc được địa điểm theo ba trạng thái loại trừ nhau: đang hoạt động, tạm ngưng, bị khóa. Bị khóa được ưu tiên.
- **FR-013**: Danh sách công khai MUST NOT để lộ địa điểm tạm ngưng hoặc bị khóa qua điều kiện trạng thái.
- **FR-014**: Danh sách địa điểm của Quản trị viên MUST có ngày tạo, giá theo giờ, giá theo đêm, số giờ tối thiểu, thời gian đệm, quận và tỉnh.
- **FR-015**: Danh sách người dùng MUST sắp được theo ngày tham gia, hai chiều; mặc định mới nhất trước.
- **FR-016**: Danh sách, chi tiết và địa điểm liên quan MUST trả số đánh giá đang hiển thị; đánh giá bị ẩn hoặc đã xóa MUST NOT được tính.
- **FR-017**: Các trường và tham số hiện có MUST giữ nguyên ý nghĩa, để bản web, mobile và CMS đang chạy không lỗi. Ngoại lệ: lọc địa điểm bằng trạng thái không hợp lệ trước đây bị bỏ qua, nay bị từ chối; tạo tiện ích trùng tên trước đây trả mục cũ, nay bị từ chối.

### Key Entities

- **Tiện ích**: tên duy nhất, biểu tượng, trạng thái bật/tắt; được nhiều địa điểm dùng.
- **Loại hình không gian**: thêm trạng thái bật/tắt; mỗi địa điểm thuộc một loại hình.
- **Khoản hoàn tiền**: không đổi dữ liệu lưu; danh sách hiển thị thêm thông tin từ đơn và địa điểm.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100% thao tác sửa, bật/tắt, xóa trên màn danh mục được lưu đúng hoặc báo lý do từ chối; không còn thao tác báo thành công mà không lưu.
- **SC-002**: Quản trị viên tìm được một khoản hoàn bất kỳ bằng một lần tìm, dù có bao nhiêu khoản mới hơn.
- **SC-003**: Mọi lựa chọn lọc và sắp xếp hợp lệ trên các màn liên quan đều làm thay đổi kết quả đúng như nhãn.
- **SC-004**: Số lượt đánh giá luôn bằng số đánh giá khách xem được tại địa điểm đó.
- **SC-005**: Toàn bộ kiểm thử tự động có từ trước vẫn đạt.

## Assumptions

- Phạm vi chỉ gồm backend. Sửa CMS, web và mobile làm ở repo tương ứng sau khi phần này xong.
- Chủ cơ sở không tự tạo tiện ích; nút này trên CMS sẽ được bỏ ở repo CMS.
- Giới hạn đã biết: form địa điểm mở lúc tiện ích đang tắt, lưu sau khi tiện ích được bật lại, sẽ bỏ tiện ích đó khỏi địa điểm. Chủ cơ sở chọn lại được.
- Xóa tiện ích là xóa hẳn, vì chỉ xóa được khi chưa ai dùng.
- Nhãn vai trò bị ngược ở màn người dùng là lỗi của CMS, không thuộc phạm vi này.

## Decision log

| ID | Type | Content | Decision / Assumption | Status | Source | Impact |
|---|---|---|---|---|---|---|
| Q-01 | GAP | Tắt loại hình/tiện ích ảnh hưởng gì tới địa điểm đang dùng? | Tiện ích tắt thì ẩn ở chi tiết và bộ lọc; loại hình tắt thì địa điểm cũ giữ nguyên | RESOLVED | Người dùng, 2026-12-23 | US1-5, US1-6, FR-008 |
| A-01 | GAP | Danh sách hiện có trả cả mục đã tắt hay cần API riêng cho Admin? | Trả cả mục đã tắt kèm trạng thái. Web và mobile đã tự lọc tiện ích tắt; phần lọc loại hình thêm ở từng repo | ASSUMED | Code 3 client | FR-005 |
| A-02 | GAP | Bộ lọc ngân hàng của màn hoàn tiền | Dùng chung ô tìm kiếm, vì tên ngân hàng cũ là chữ tự do | ASSUMED | Code CMS | FR-009 |
| A-03 | GAP | Lựa chọn "Chờ duyệt" của địa điểm | Từ chối; bỏ lựa chọn này ở repo CMS | ASSUMED | Code CMS, dữ liệu | FR-012, FR-017 |
| A-04 | GAP | Tạo tiện ích trùng tên đang trả thành công với mục cũ, biểu tượng vừa chọn bị bỏ âm thầm | Từ chối với lý do trùng tên, giống khi đổi tên | ASSUMED | Phân tích độc lập | FR-002, FR-017, SC-001 |
| C-01 | CONFLICT | Lượt trao đổi trước đề xuất ẩn nút sửa tiện ích, SRS FR-10.1 yêu cầu có | Theo SRS | CONFIRMED | SRS Tuần 4 FR-10.1, người dùng chọn làm backend trước | FR-001 |
