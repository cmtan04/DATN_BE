# Research: 015-host-qa

Khảo sát trên `develop` @ `d1cfe83`.

## R1. Lưu hỏi đáp
- **Decision**: Một bảng `tb_location_question`, câu trả lời nằm cùng dòng.
- **Rationale**: Mỗi câu một trả lời, giống `ownerReply` của `tb_location_review`.
- **Alternatives**: Dùng lại `tb_location_review`: bảng đó bắt buộc có đơn và điểm sao. Bảng trả lời riêng: chỉ cần khi có nhiều lượt.

## R2. Một quy tắc mở thông tin liên hệ
- **Decision**: `src/utils/contact-visibility.util.ts`: `contactOpensAt(booking)` = `refundCheckInAt` trừ 72 giờ, và `isContactOpen(booking, now)`. Đúng khi `CHECKED_IN`, hoặc `CONFIRMED` và `now > contactOpensAt`.
- **Rationale**: Dùng đúng mốc của `calculateRefundPercentage` (`>= 72` giờ hoàn 100%), nên lúc số mở thì khách không còn hủy miễn phí. `CONFIRMED` nghĩa là cọc đã trả.
- **Phụ thuộc**: `refundCheckInAt` do 014 tách ra, nên code 015 bắt đầu sau khi 014 vào `develop`.

## R3. Nơi đang lộ thông tin liên hệ
| Nơi | Hiện nay | Sau |
|---|---|---|
| `LocationRepository.getLocationOwner` (công khai) | Số chủ phòng | Bỏ trường |
| `OwnerBookingService.getOwnerBookings`, `getOwnerBookingDetail` | Email, số của khách | Theo R2, từng đơn |
| `OwnerBookingService.getOwnerCustomers` | Email, số | Theo R2, từng khách |
| `ReportService.getOwnerRevenueReport` → `recentCustomers` | Email, số | Theo R2, từng khách |
| Vé `getBookingTicket` | Chỉ thông tin của chính khách | Thêm chủ phòng theo R2 |
| Các route của Quản trị viên | Đủ | Không đổi |

Email và thông báo gửi đi không chứa thông tin liên hệ của bên kia.

## R4. Danh sách khách hàng
- **Decision**: Sau khi lấy trang, một truy vấn lấy các đơn `CONFIRMED`, `CHECKED_IN` của những khách đó tại địa điểm của Chủ cơ sở, lọc bằng `isContactOpen`, rồi xóa email và số của khách không có đơn nào mở. Đặt trong `src/utils/customer-stats.util.ts`, dùng cho cả danh sách khách và báo cáo.
- **Rationale**: Không viết lại quy tắc bằng SQL.

## R5. Tìm kiếm của Chủ cơ sở
- **Decision**: Bỏ điều kiện email ở danh sách đơn; bỏ email và số ở danh sách khách.
- **Rationale**: Nếu còn khớp, Chủ cơ sở dò được thông tin đang ẩn. Vẫn tìm được theo tên, mã đơn, địa điểm.

## R6. Lọc nội dung
- **Decision**: Hàm thuần `findContactInfo(text)` trong `src/utils/contact-filter.util.ts`, chuẩn hóa NFKC, trả loại đầu tiên gặp: điện thoại, email, liên kết. Dùng ở service, trả `400` với thông báo tiếng Việt.
- Điện thoại: `0` hoặc `84`/`+84`, rồi đầu số di động `3|5|7|8|9` với 8 số nữa, hoặc đầu `2` với 9 số nữa; giữa các số có thể có dấu cách, chấm, gạch ngang; không dính liền chữ số khác.
- Liên kết: `http(s)://`, `www.`, hoặc tên miền có đuôi phổ biến (`com`, `vn`, `net`, `org`, `me`, `io`, `info`).
- **Giới hạn đã biết**: ngày viết `05.12.2026 10` có thể bị nhầm là số; số viết bằng chữ không bị bắt. Quản trị viên ẩn thủ công.
- **Alternatives**: Dịch vụ kiểm duyệt ngoài: thêm phụ thuộc và gửi dữ liệu ra ngoài.

## R7. Giới hạn 3 câu
- **Decision**: Trong giao dịch `READ_COMMITTED`, khóa dòng người hỏi rồi đếm câu chưa trả lời, chưa ẩn. Giới hạn chung theo IP đã có `ThrottlerGuard`.

## R8. Trả lời
- **Decision**: Khóa dòng câu hỏi, giống `replyReview`. Lần đầu mới gửi thông báo, `eventKey` cố định theo câu hỏi.
- Đọc địa điểm theo điều kiện công khai có sẵn `isPublicLocationAvailable`.

## R9. Thông báo
- **Decision**: Thêm `QUESTION_CREATED`, `QUESTION_ANSWERED`; loại sau vào danh sách đẩy. Cột loại là `varchar(50)`, không cần migration. Nội dung thông báo không chứa câu hỏi hoặc trả lời.

## R10. Hiến pháp
- **Decision**: Mục IV từ 24 lên 25 bảng, phiên bản 1.3.0. Chỉ sửa sau khi người dùng duyệt.

## R11. Thứ tự phát hành
Bỏ số khỏi trang địa điểm làm nút gọi trên web và mobile tự ẩn, không lỗi (hai app đều kiểm tra giá trị trước khi hiện). Khách chưa thấy số ở vé cho tới khi web và mobile cập nhật, nên phát hành client sát với backend.
