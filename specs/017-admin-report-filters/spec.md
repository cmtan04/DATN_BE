# Feature Specification: Tài khoản mới và lọc theo loại hình, khu vực cho thống kê Admin

**Feature Branch**: `017-admin-report-filters`

**Created**: 2026-12-23

**Status**: Draft

**Input**: Phần còn thiếu của UC-08.2 (SRS 4.8): "tiêu chí thống kê theo loại hình/khu vực" và "số lượng Khách hàng và Chủ cơ sở mới". Phạm vi đã được người dùng duyệt ở GATE 0.

## Clarifications

### Session 2026-12-23

- Quét theo danh mục của `/speckit-clarify`: không có điểm chặn. Bốn điểm nghiệp vụ đã được duyệt ở GATE 0 (A-01 đến A-04).
- Ba điểm còn lại đảo lại dễ, không đụng dữ liệu hay cam kết với khách, nên ghi `ASSUMED` chờ duyệt ở GATE 2 (A-05 đến A-07).
- `/speckit-analyze` phát hiện thêm một điểm nghiệp vụ, ghi ở A-08.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Biết số tài khoản mới trong kỳ (Priority: P1)

Quản trị viên xem trong kỳ có bao nhiêu khách mới và chủ cơ sở mới.

**Why this priority**: UC-08.2 bước 3 yêu cầu; hiện chỉ có tổng đến nay nên không thấy tăng trưởng.

**Independent Test**: Tạo tài khoản và duyệt hồ sơ ở hai kỳ khác nhau; mỗi kỳ trả đúng số của mình.

**Acceptance Scenarios**:

1. **Given** có khách đăng ký trong kỳ và ngoài kỳ, **When** xem tổng quan của kỳ, **Then** số khách mới chỉ gồm người đăng ký trong kỳ.
2. **Given** một hồ sơ chủ cơ sở gửi ở kỳ trước và được duyệt trong kỳ này, **When** xem từng kỳ, **Then** người đó là chủ cơ sở mới của kỳ này, không phải kỳ trước.
3. **Given** một khách đăng ký tháng trước rồi thành chủ cơ sở tháng này, **When** xem tháng trước, **Then** số khách mới của tháng trước không đổi.
4. **Given** kỳ không có ai đăng ký hay được duyệt, **When** xem tổng quan, **Then** cả hai số bằng 0.

---

### User Story 2 - Lọc theo loại hình và khu vực (Priority: P1)

Quản trị viên xem số liệu của riêng một loại hình, một tỉnh/thành, hoặc cả hai.

**Why this priority**: UC-08.2 bước 2 yêu cầu.

**Independent Test**: Có địa điểm khác loại, khác tỉnh; lọc từng tiêu chí rồi kết hợp, so với số tính tay.

**Acceptance Scenarios**:

1. **Given** có đơn ở nhiều loại hình, **When** lọc một loại, **Then** doanh thu, số đơn, trạng thái, biểu đồ, tỷ lệ lấp đầy và số địa điểm chỉ tính các địa điểm thuộc loại đó.
2. **Given** có đơn ở nhiều tỉnh, **When** lọc một tỉnh, **Then** kết quả chỉ gồm tỉnh đó.
3. **Given** chọn cả loại hình và tỉnh, **When** xem, **Then** chỉ tính địa điểm khớp cả hai.
4. **Given** cùng kỳ và bộ lọc, **When** so tổng quan, báo cáo và tệp CSV, **Then** doanh thu bằng nhau.
5. **Given** bộ lọc không khớp địa điểm nào, **When** xem, **Then** mọi số theo địa điểm bằng 0, biểu đồ đủ mốc thời gian, CSV chỉ có hàng tiêu đề, không báo lỗi.
6. **Given** không dùng bộ lọc mới, **When** xem, **Then** mọi số giống hệt trước khi có tính năng này, trừ ngoại lệ ở A-06.

---

### User Story 3 - Chọn tỉnh từ danh sách có thật (Priority: P2)

Quản trị viên chọn tỉnh từ danh sách thay vì gõ tay.

**Why this priority**: Tên tỉnh được lưu dạng chữ tự do; gõ tay dễ ra kết quả trống.

**Independent Test**: Thêm địa điểm ở tỉnh mới; tỉnh đó có trong danh sách, không trùng lặp.

**Acceptance Scenarios**:

1. **Given** nhiều địa điểm cùng tỉnh, **When** lấy danh sách, **Then** mỗi tỉnh có một lần, xếp theo tên.
2. **Given** một tỉnh lấy từ danh sách, **When** dùng để lọc, **Then** luôn khớp ít nhất một địa điểm.

### Edge Cases

- Địa điểm đang ẩn, bị khóa hoặc đã xóa: vẫn tính tiền và đơn đã phát sinh, để tổng các loại hình bằng tổng toàn hệ thống. Địa điểm đã xóa không có trong số địa điểm, số phòng, đơn gần đây và khách gần đây, dù có lọc hay không, như hiện nay.
- Địa điểm chưa có loại hình: không thuộc loại nào, vẫn nằm trong tổng khi không lọc.
- Tên tỉnh chỉ khác hoa thường hoặc dấu ("Ha Noi", "Hà Nội"): coi là một. Chữ "đ" và "d" vẫn khác nhau, nên "Đà Nẵng" và "Da Nang" là hai mục (như A-04).
- Tên tỉnh viết khác hẳn ("TP. Hồ Chí Minh", "Hồ Chí Minh"): là hai mục.
- Bộ lọc sai kiểu, tỉnh để trống: báo lỗi dữ liệu vào. Loại hình hoặc tỉnh không tồn tại: kết quả 0.
- Người đăng ký chưa xác thực email: chưa phải khách mới.
- Chủ cơ sở không có hồ sơ duyệt (dữ liệu cũ): không có ngày duyệt nên không tính là mới.
- Người có nhiều hồ sơ được duyệt trong kỳ: tính một lần.
- Tài khoản hoặc hồ sơ gần nửa đêm: theo ngày Việt Nam, như doanh thu.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Tổng quan Admin MUST trả số khách mới trong kỳ: tài khoản không phải Quản trị viên, đã xác thực email, đăng ký trong kỳ, kể cả người nay đã là chủ cơ sở.
- **FR-002**: Tổng quan Admin MUST trả số chủ cơ sở mới trong kỳ: số người có hồ sơ được duyệt trong kỳ, theo ngày duyệt.
- **FR-003**: Tổng quan, báo cáo và CSV của Admin MUST nhận lọc theo loại hình, theo tỉnh/thành, hoặc kết hợp, cùng với kỳ và địa điểm.
- **FR-004**: Bộ lọc MUST áp dụng cho mọi số gắn với địa điểm: doanh thu, số đơn, trạng thái, biểu đồ, tỷ lệ lấp đầy, số địa điểm, đơn gần đây, khách gần đây, từng dòng CSV.
- **FR-005**: Bộ lọc MUST NOT thay đổi số người dùng, số chủ cơ sở, tài khoản mới và hàng đợi chờ xử lý.
- **FR-006**: Quản trị viên MUST lấy được danh sách tỉnh/thành đang có địa điểm, không trùng, xếp theo tên.
- **FR-007**: Khi không dùng bộ lọc mới, mọi trường đang có MUST giữ nguyên tên, kiểu và giá trị. Ngoại lệ duy nhất: tổng quan nay áp dụng tham số địa điểm mà trước đây nó bỏ qua (A-06).
- **FR-008**: Thống kê của Chủ cơ sở MUST giữ nguyên.
- **FR-009**: Chỉ Quản trị viên trên CMS MUST dùng được các khả năng trên.
- **FR-010**: Bộ lọc sai định dạng MUST bị từ chối với lỗi dữ liệu vào; giá trị không khớp MUST cho kết quả 0.

### Key Entities

- **Bộ lọc thống kê Admin**: kỳ, địa điểm, loại hình, tỉnh/thành; các tiêu chí kết hợp bằng "và".

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Ở 100% ca kiểm thử, doanh thu và số đơn cộng theo mọi loại hình có trong danh sách, thêm phần của địa điểm không thuộc loại nào trong danh sách, bằng số toàn hệ thống; tương tự với tỉnh. Phần "không thuộc" gồm địa điểm chưa gán và địa điểm đã xóa mà loại hình hoặc tỉnh không còn trong danh sách.
- **SC-002**: Tổng quan, báo cáo và CSV bằng nhau về doanh thu ở 100% ca kiểm thử có bộ lọc.
- **SC-003**: Toàn bộ ca kiểm thử UC-08 hiện có đạt mà không phải sửa số mong đợi.
- **SC-004**: Với 5.000 đơn trong một năm, mỗi lượt xem có bộ lọc xong trong 1 giây.

## Assumptions

- Danh sách loại hình hiện có đã gồm cả loại ngừng dùng nên dùng lại được.
- Không đổi cấu trúc dữ liệu.
- Khách mới và chủ cơ sở mới là hai số độc lập; một người có thể nằm ở cả hai (A-08), nên không cộng chúng lại.
- Người xác thực email muộn được tính vào ngày đăng ký, nên số khách mới của kỳ cũ có thể tăng nhẹ, không giảm vì đổi vai trò.
- Ngoài phạm vi: màn hình CMS (làm sau, ở `cms-datn`), chuẩn hóa tên tỉnh, tệp Excel, chi tiết giao dịch.

## Decision log

| ID | Type | Content | Decision / Assumption | Status | Source | Impact |
|---|---|---|---|---|---|---|
| A-01 | GAP | Người từng là khách, nay là chủ cơ sở, có phải khách mới? | Có, theo ngày đăng ký, để số kỳ cũ không giảm | CONFIRMED | Người dùng duyệt GATE 0 | FR-001 |
| A-02 | GAP | Chủ cơ sở mới tính theo ngày gửi hay ngày duyệt? | Ngày duyệt | CONFIRMED | Người dùng duyệt GATE 0 | FR-002 |
| A-03 | GAP | Tài khoản mới có theo bộ lọc loại hình, khu vực? | Không, tài khoản không gắn với địa điểm | CONFIRMED | Người dùng duyệt GATE 0 | FR-005 |
| A-04 | GAP | Tên tỉnh viết khác nhau | Giữ riêng, không chuẩn hóa | CONFIRMED | Người dùng duyệt GATE 0 | FR-006 |
| A-05 | GAP | Đăng ký nhưng chưa xác thực email có phải khách mới? | Không, vì chưa đăng nhập được; số tổng người dùng hiện có vẫn đếm như cũ | CONFIRMED | `/speckit-clarify`, duyệt ở GATE 2 | FR-001 |
| A-06 | GAP | Số địa điểm và đơn gần đây có theo bộ lọc? Tổng quan hiện nhận `locationId` nhưng bỏ qua | Có, vì đều gắn với địa điểm; tổng quan áp dụng cả `locationId` | CONFIRMED | `/speckit-clarify`, duyệt ở GATE 2 | FR-004 |
| A-07 | GAP | Tiền và đơn của địa điểm đã xóa khi lọc | Vẫn tính, như khi không lọc, để các phần cộng lại bằng tổng | CONFIRMED | `/speckit-clarify`, duyệt ở GATE 2 | FR-004, SC-001 |
| A-08 | GAP | Người đăng ký thẳng làm chủ cơ sở có phải khách mới? | Có, vì trước khi duyệt họ là tài khoản khách bình thường; sau khi duyệt có mặt ở cả hai số | CONFIRMED | `/speckit-analyze` F7, duyệt ở GATE 2 | FR-001 |
