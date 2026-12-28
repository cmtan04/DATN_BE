# Feature Specification: Danh mục lỗi chung

**Feature Branch**: `022-error-catalog`

**Created**: 2026-12-24

**Status**: Draft

**Input**: User description: "Có nhiều chỗ phản hồi thất bại in thẳng tiếng Anh" → "Dùng danh mục lỗi": mỗi lỗi có một mã ổn định và một câu tiếng Việt, khai báo ở một nơi; lỗi nhập liệu chỉ rõ từng trường; ứng dụng đang chạy không bị hỏng.

## User Scenarios & Testing *(mandatory)*

Trong tài liệu này, "ứng dụng" là CMS, web và app. "Mã lỗi" là tên cố định của một loại lỗi, dùng cho phần mềm. "Câu báo lỗi" là câu tiếng Việt cho người dùng đọc.

### User Story 1 - Người dùng đọc được mọi câu báo lỗi (Priority: P1)

Khi một thao tác thất bại, người dùng thấy một câu tiếng Việt có dấu, nói rõ chuyện gì xảy ra.

**Why this priority**: Đây là vấn đề được báo. Hiện nhiều câu là tiếng Anh hoặc tiếng Việt không dấu.

**Independent Test**: Gây ra các lỗi thường gặp (sai mật khẩu, email đã dùng, tài khoản bị khóa, không tìm thấy đơn, không đủ quyền) và đọc câu trả về.

**Acceptance Scenarios**:

1. **Given** tài khoản có thật, **When** đăng nhập sai mật khẩu, **Then** câu trả về là tiếng Việt có dấu và mã lỗi cho biết sai thông tin đăng nhập.
2. **Given** một email đã đăng ký, **When** đăng ký lại, **Then** câu trả về nói email đã được sử dụng.
3. **Given** phiên đăng nhập đã bị thu hồi, **When** gọi một chức năng cần đăng nhập, **Then** câu trả về yêu cầu đăng nhập lại.
4. **Given** lỗi có số liệu đi kèm (số giờ tối thiểu, số tiền còn thiếu, thời điểm đã xử lý), **When** lỗi xảy ra, **Then** câu trả về vẫn có đúng số liệu đó.
5. **Given** địa chỉ hoặc mã số không hợp lệ trên đường dẫn, **When** gọi, **Then** câu trả về vẫn là tiếng Việt.

---

### User Story 2 - Lỗi nhập liệu chỉ đúng trường (Priority: P1)

Khi dữ liệu gửi lên không hợp lệ, phản hồi cho biết trường nào sai và vì sao.

**Why this priority**: Phần lớn câu tiếng Anh còn lại là câu kiểm tra dữ liệu mặc định, ví dụ "page must be an integer number".

**Independent Test**: Gửi biểu mẫu có hai trường sai rồi đọc phản hồi.

**Acceptance Scenarios**:

1. **Given** biểu mẫu có hai trường sai, **When** gửi, **Then** phản hồi liệt kê cả hai trường, mỗi trường kèm câu tiếng Việt.
2. **Given** trường nằm trong một mục của danh sách, **When** trường đó sai, **Then** phản hồi cho biết mục thứ mấy.
3. **Given** trường đã có câu báo riêng, **When** trường sai, **Then** giữ câu riêng đó, không thay bằng câu chung.
4. **Given** một trường vi phạm nhiều quy tắc, **When** gửi, **Then** không có hai câu giống hệt nhau cho cùng một trường.

---

### User Story 3 - Lỗi hệ thống không lộ chi tiết kỹ thuật (Priority: P1)

Khi cổng thanh toán, kho ảnh, cấu hình hoặc cơ sở dữ liệu gặp lỗi, người dùng thấy câu chung; người vận hành vẫn xem được chi tiết.

**Why this priority**: Câu lỗi của bên thứ ba và tên biến cấu hình hiện đang lọt ra ngoài.

**Independent Test**: Giả lập lỗi từ cổng thanh toán và kho ảnh, so phản hồi với nhật ký.

**Acceptance Scenarios**:

1. **Given** cổng thanh toán từ chối yêu cầu, **When** người dùng thanh toán, **Then** phản hồi là câu tiếng Việt chung, còn nhật ký có câu gốc của cổng.
2. **Given** thiếu một cấu hình, **When** chức năng cần nó chạy, **Then** phản hồi không chứa tên cấu hình, còn nhật ký có.
3. **Given** một lỗi không lường trước, **When** xảy ra, **Then** phản hồi có mã lỗi chung và câu tiếng Việt, không có nội dung lỗi gốc.

---

### User Story 4 - Ứng dụng đang chạy không bị ảnh hưởng (Priority: P1)

CMS, web và app chưa cập nhật vẫn hiển thị được lỗi và vẫn xử lý đúng như trước.

**Why this priority**: Ba ứng dụng được sửa sau. App đã cài trên máy không cập nhật cùng lúc.

**Independent Test**: Chạy bộ kiểm thử hiện có của backend và so phần phản hồi cũ trước và sau.

**Acceptance Scenarios**:

1. **Given** một lỗi bất kỳ đã có từ trước, **When** nó xảy ra, **Then** trạng thái phản hồi và các phần cũ vẫn còn, cùng kiểu dữ liệu; chỉ có phần mới được thêm.
2. **Given** lỗi nhập liệu, **When** ứng dụng cũ đọc phần câu báo lỗi, **Then** nó vẫn nhận một danh sách câu.
3. **Given** lỗi "đơn đã xử lý" có kèm thời điểm, **When** xảy ra, **Then** thời điểm đó vẫn còn.

---

### User Story 5 - Lỗi mới luôn đi qua danh mục (Priority: P2)

Người phát triển thêm lỗi bằng cách khai báo mã và câu ở danh mục. Nếu bỏ qua danh mục, bước kiểm tra tự động báo lỗi.

**Why this priority**: Không có rào chặn thì câu tiếng Anh sẽ quay lại.

**Independent Test**: Thêm thử một lỗi viết câu trực tiếp và chạy bộ kiểm tra.

**Acceptance Scenarios**:

1. **Given** mã nguồn có một lỗi viết câu trực tiếp, **When** chạy kiểm tra, **Then** kiểm tra thất bại và chỉ ra tệp đó.
2. **Given** danh mục có một câu trống hoặc không có dấu tiếng Việt, **When** chạy kiểm tra, **Then** kiểm tra thất bại.

### Edge Cases

- Quá nhiều yêu cầu trong một phút: giữ câu tiếng Việt hiện có, thêm mã lỗi.
- Tệp quá lớn bị chặn trước khi vào xử lý: vẫn trả câu tiếng Việt.
- Đường dẫn không tồn tại: trả câu tiếng Việt và mã "không tìm thấy".
- Kết nối nhận dữ liệu liên tục bị từ chối khi mở: phản hồi cùng dạng với lỗi thường.
- Kết nối đó gặp lỗi sau khi đã mở: người dùng chỉ nhận câu tiếng Việt chung, chi tiết gốc vào nhật ký.
- App hiện nay chỉ hiện lối tắt "xác thực email" khi câu báo có cụm "xác thực": câu báo email chưa xác thực phải có cụm này, các câu lỗi đăng nhập khác không được có.
- Lỗi xảy ra sau khi phản hồi đã bắt đầu gửi: không gửi phản hồi lần hai.
- Lỗi cơ sở dữ liệu: nhật ký tiếp tục không ghi giá trị tham số (số tài khoản, mật khẩu đã băm, mã phiên).
- Mã nội bộ đang dựa vào loại lỗi để rẽ nhánh (bỏ qua xung đột, phân biệt "không tìm thấy" với "không kết nối được cổng") phải chạy như trước.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Mỗi phản hồi lỗi MUST có mã lỗi, câu báo lỗi và trạng thái phản hồi.
- **FR-002**: Mọi mã lỗi cùng trạng thái và câu tiếng Việt MUST được khai báo ở một danh mục duy nhất.
- **FR-003**: Mã lỗi MUST ổn định: đổi câu chữ không đổi mã.
- **FR-004**: Mọi câu báo lỗi trả cho ứng dụng MUST là tiếng Việt có dấu, trừ tên riêng, tên trường và giá trị cho phép.
- **FR-005**: Câu báo lỗi MUST cho phép chèn số liệu của từng trường hợp.
- **FR-006**: Lỗi nhập liệu MUST liệt kê từng trường sai kèm câu của trường đó, gồm cả trường nằm trong danh sách.
- **FR-007**: Câu báo riêng đã khai báo cho một trường MUST được giữ.
- **FR-008**: Lỗi từ bên thứ ba, cấu hình và lỗi không lường trước MUST trả câu chung và MUST ghi chi tiết gốc vào nhật ký.
- **FR-009**: Nhật ký MUST NOT chứa giá trị tham số của câu lệnh cơ sở dữ liệu.
- **FR-010**: Trạng thái phản hồi và các phần đã có của phản hồi lỗi MUST giữ nguyên tên và kiểu dữ liệu.
- **FR-011**: Các luồng nội bộ đang rẽ nhánh theo loại lỗi MUST giữ nguyên hành vi.
- **FR-012**: Kiểm tra tự động MUST thất bại khi có lỗi trả cho ứng dụng được tạo trực tiếp ngoài danh mục. Lỗi nội bộ không dành cho ứng dụng được trả bằng câu chung (FR-008).
- **FR-013**: Tài liệu API MUST mô tả dạng phản hồi lỗi mới và danh sách mã lỗi.

### Key Entities

- **Mục lỗi**: mã lỗi, trạng thái phản hồi, câu báo lỗi (có thể có chỗ chèn số liệu).
- **Phản hồi lỗi**: trạng thái, mã lỗi, câu báo lỗi, danh sách lỗi theo trường (chỉ với lỗi nhập liệu), dữ liệu kèm theo đã có từ trước.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100% lỗi do hệ thống chủ động trả về có mã lỗi và câu tiếng Việt có dấu.
- **SC-002**: 0 chỗ báo lỗi viết câu trực tiếp ngoài danh mục.
- **SC-003**: 0 phản hồi lỗi chứa câu gốc của bên thứ ba hoặc tên cấu hình.
- **SC-004**: 100% kiểm thử hiện có vẫn đạt; chỉ được sửa kiểm thử đang so đúng câu chữ cũ, và chuyển chỗ kiểm thử của phần bị thay thế mà không bỏ điều nó kiểm tra.
- **SC-005**: Một lỗi mới chỉ cần khai báo ở một nơi trước khi dùng.

## Assumptions

- Chỉ có tiếng Việt. Thêm ngôn ngữ khác nằm ngoài phạm vi.
- Phạm vi là backend. CMS, web và app dùng mã lỗi ở các tính năng riêng, làm sau theo thứ tự đó.
- Câu báo thành công nằm ngoài phạm vi; ứng dụng tự quyết định câu đó.
- Không đổi cơ sở dữ liệu.
- Lý do payOS từ chối một lệnh chuyển tiền, đang lưu và hiện cho Quản trị viên trong phản hồi thành công, nằm ngoài phạm vi.

## Decision log

| ID | Type | Content | Decision / Assumption | Status | Source | Impact |
|---|---|---|---|---|---|---|
| C-01 | CONFLICT | Dịch mã lỗi ở đâu? | Ở backend, một danh mục chung cho 3 ứng dụng | CONFIRMED | Người dùng, 2026-12-24 | FR-002 |
| C-02 | GAP | Có đổi phần câu báo lỗi hiện có không? | Giữ nguyên tên và kiểu, chỉ thêm phần mới | CONFIRMED | Người dùng, 2026-12-24 | FR-010 |
| A-01 | GAP | Câu tiếng Việt không dấu có sửa luôn không? | Có, khi đưa vào danh mục | ASSUMED | Phân tích mã nguồn | FR-004 |
| A-02 | GAP | Đăng nhập có tiếp tục báo riêng "bị khóa", "chưa xác thực email" không? | Có, như hiện nay: chỉ báo sau khi mật khẩu đúng | ASSUMED | Phân tích mã nguồn | US1 |
| A-03 | GAP | Câu báo thành công bằng tiếng Anh | Sửa ở ứng dụng, không sửa ở backend | ASSUMED | Phân tích mã nguồn | Phạm vi |
| A-04 | GAP | Lý do payOS từ chối lệnh chuyển tiền, hiện ở CMS | Giữ nguyên câu gốc vì Quản trị viên cần để xử lý | ASSUMED | Phân tích độc lập | Phạm vi |
