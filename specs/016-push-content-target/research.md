# Research: 016-push-content-target

## R1. Nơi giữ đích điều hướng

- **Decision**: Hai cột `bookingCode`, `locationId` trên `tb_notification`.
- **Rationale**: Danh sách trong ứng dụng và thông báo đẩy dùng cùng dữ liệu. Có kiểu rõ ràng.
- **Alternatives considered**: Chỉ gắn vào thông báo đẩy (danh sách vẫn không mở đúng đơn); một cột JSON (mất kiểu, chưa cần); tách từ câu chữ hoặc `eventKey` (dễ hỏng, `eventKey` chỉ có id).

## R2. Phân biệt khách và Chủ cơ sở

- **Decision**: Chỉ ghi `bookingCode` vào dòng của khách.
- **Rationale**: Cùng một `type` được gửi cho cả hai phía; ứng dụng di động chỉ đọc được đơn của chính người dùng.
- **Alternatives considered**: Thêm trường vai trò người nhận (thừa khi thiếu mã đã đủ phân biệt).

## R3. Nội dung đẩy

- **Decision**: `title`, `message` của dòng đã lưu. `BANK_ACCOUNT_CHANGED` và `OWNER_PAYOUT` chỉ có tiêu đề kèm "Mở ứng dụng để xem chi tiết.".
- **Rationale**: Chỉ hai loại này có tên ngân hàng, số tài khoản đã che và mã giao dịch; 002 FR-010 cấm đưa dữ liệu thanh toán nhạy cảm ra ngoài. Số tiền hoàn và lý do gửi cho khách vẫn được đẩy (C-02).
- **Alternatives considered**: Đẩy nguyên văn mọi loại (lộ trên màn hình khóa); giữ câu chung (không đạt yêu cầu).

## R4. Giới hạn kích thước

- **Decision**: Cắt nội dung ở 500 điểm mã Unicode.
- **Rationale**: FCM giới hạn 4096 byte mỗi thông điệp. Trường hợp xấu nhất, gồm cả `data`, `android` và JSON, là 3277 byte. Cắt theo điểm mã nên không vỡ ký tự.
- **Alternatives considered**: Đếm byte (phức tạp hơn, không lợi gì thêm).

## R5. Hiển thị trên Android

- **Decision**: `android: { priority: 'high', notification: { channelId: 'default' } }`.
- **Rationale**: Ưu tiên mặc định của tin có `notification` đã là cao, nhưng ghi rõ để không phụ thuộc mặc định. Kênh `default` do ứng dụng tạo với mức quan trọng cao nhất nên hiện nổi trên màn hình.
- **Alternatives considered**: Tin chỉ có `data` để ứng dụng tự vẽ (không hiện khi ứng dụng bị tắt hẳn).

## R6. Mã đơn khi hoàn tiền

- **Decision**: `tellGuest` đọc `bookingCode` theo `refund.bookingId` qua manager của giao dịch hiện tại; không thấy thì để trống.
- **Rationale**: Yêu cầu hoàn tiền không giữ mã đơn. Một truy vấn theo khóa chính, chỉ chạy khi quản trị viên thao tác.
- **Alternatives considered**: Sửa `lockRefund` để join (đổi phạm vi khóa).
