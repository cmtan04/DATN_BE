# Research: 015-host-qa

Khảo sát trên `develop` @ `d1cfe83`.

## R1. Lưu hỏi đáp
- **Decision**: Một bảng `tb_location_question`, câu trả lời nằm cùng dòng.
- **Rationale**: Mỗi câu một trả lời, giống `ownerReply` của `tb_location_review`.
- **Alternatives**: Dùng lại `tb_location_review`: bảng đó bắt buộc có đơn và điểm sao. Bảng trả lời riêng: chỉ cần khi có nhiều lượt.

## R2. Một quy tắc mở thông tin liên hệ
- **Decision**: `src/utils/contact-visibility.util.ts`: `contactOpensAt(booking)` = `refundCheckInAt` trừ 72 giờ, và `isContactOpen(booking, now)`. Đúng khi `CHECKED_IN`, hoặc `CONFIRMED` và `contactOpensAt < now < stayEndOf(booking)`.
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
- Trước khi so: đổi mọi loại gạch Unicode (`\p{Pd}`) thành `-`; bỏ ngày hợp lệ `dd[-./]mm[-./]20yy` khi tìm số điện thoại.
- Điện thoại: `0`, hoặc `84` có thể kèm `+`/`00` ở trước và `0` ở sau; rồi `3|5|7|8|9` với 8 số nữa, hoặc `2` với 9 số nữa; hoặc `1800`/`1900` viết liền, theo sau là 4–6 số nữa (viết liền để không nhầm giá `1.900.000`). Giữa các số có thể có dấu cách, chấm, ngoặc, gạch; không dính chữ số khác.
- Liên kết: `http(s)://`, `www.`, tên miền đuôi `com`, `vn`, `net`, `org`, `me`, `io`, `info`, hoặc tên miền bất kỳ có đường dẫn theo sau (`bit.ly/abc`).
- **Bộ mẫu SC-003**, đã thử trên bản nháp của mẫu so:
  - Chặn: `0912345678`, `091 234 5678`, `0912.345.678`, `+84 912 345 678`, `+840912345678`, `0084912345678`, `+84(0)912345678`, `(091) 234 5678`, `0912–345–678`, `028 3822 1234`, `1900 1234`, `a@b.com`, `https://x.y`, `zalo.me/091`, `bit.ly/abc`, `fb.gg/x`, `stayhub.vn`
  - Cho qua: `1.500.000đ`, `2.000.000/đêm`, `từ 1.900.000 đến 2.500.000`, `1.900.000 2 người`, `1.800.000-2.500.000`, `1.900.000.000`, `25/12/2026`, `05-12-2026 14:00`, `05-12-2026 - 07-12-2026`, `05.12.2026 10 người`, `10 người 2 phòng 45m2`, `phòng tốt.Có bếp không?`, `12h/14h`
- **Sửa sau review code**: không xóa giá trước khi tìm số, vì đuôi số viết `+84 912.345.678` trông như giá. Thay vào đó, không bắt đầu so từ giữa một giá. Giữa hai số có tối đa 5 ký tự ngăn cách. `1800`/`1900` theo sau là `000` được coi là giá. `TP.HCM/HN` không phải liên kết.
- **Giới hạn đã biết**: giá đúng dạng `84.500.000.000`, cặp số `1900 2500` và chữ như `Co.opmart/chợ` bị chặn nhầm; số viết bằng chữ, số tổng đài dạng `1800 000x`, mã quốc gia bị tách đôi (`8 4 912…`) và tên miền lạ không có đường dẫn không bị bắt. Quản trị viên ẩn thủ công.
- **Alternatives**: Dịch vụ kiểm duyệt ngoài: thêm phụ thuộc và gửi dữ liệu ra ngoài.

## R7. Giới hạn 3 câu
- **Decision**: Trong giao dịch `READ_COMMITTED`, khóa dòng người hỏi rồi đếm câu chưa trả lời, chưa ẩn. Giới hạn chung theo IP đã có `ThrottlerGuard`.

## R8. Trả lời
- **Decision**: Trả lời và ẩn/hiện đều chạy trong giao dịch `READ_COMMITTED` và khóa dòng câu hỏi, vì `save()` có thể ghi đè thay đổi của bên kia. Lần trả lời đầu mới gửi thông báo, `eventKey` cố định theo câu hỏi.
- Hỏi và xem công khai: kiểm tra bằng `isPublicLocationAvailable`; đọc thêm `ownerId`, `name` để từ chối chủ địa điểm và gửi thông báo.
- Trả lời: chỉ kiểm tra sở hữu, không cần địa điểm đang mở.

## R9. Thông báo
- **Decision**: Thêm `QUESTION_CREATED`, `QUESTION_ANSWERED`; loại sau vào `pushTypes`. Phải gọi `stage([...], question.userId)`: thiếu tham số thứ hai thì không đẩy. Cột loại là `varchar(50)`, không cần migration. Nội dung thông báo không chứa câu hỏi hoặc trả lời.

## R10. Hiến pháp
- **Decision**: Mục IV từ 24 lên 25 bảng, phiên bản 1.3.0. Chỉ sửa sau khi người dùng duyệt.

## R11. Thứ tự phát hành
Bỏ số khỏi trang địa điểm làm nút gọi trên web và mobile tự ẩn, không lỗi (hai app đều kiểm tra giá trị trước khi hiện). Khách chưa thấy số ở vé cho tới khi web và mobile cập nhật, nên phát hành client sát với backend.
