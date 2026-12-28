# Research: 019-notification-audience

## R1. Cách biết thông báo thuộc phía nào

- **Decision**: Cột `audience` (`client`, `cms`, hoặc NULL là cả hai) trên `tb_notification`, dùng lại kiểu `TokenAudience`.
- **Rationale**: `PAYMENT_SUCCEEDED`, `BOOKING_CREATED`, `BOOKING_CANCELLED`, `HOLD_EXPIRED`, `NO_SHOW_DECIDED` dùng chung cho khách và Chủ cơ sở, `GENERAL` dùng cho nhiều việc, nên `type` không đủ. Lọc phải nằm trong SQL thì phân trang và bộ đếm mới đúng.
- **Alternatives considered**: Suy ra từ `bookingCode` trống (sai với dòng cũ và loại không gắn đơn); tách thêm loại cho Chủ cơ sở (vỡ nhãn và điều hướng của 3 client); lọc ở client (bộ đếm và phân trang sai, vẫn bị đẩy).

## R2. Nguồn của phía khi đọc

- **Decision**: REST dùng `aud` trong token (`@User('aud')`), SSE dùng `aud` của phiên do `verifyNotificationSession` trả về. Thiếu `aud` thì `JwtStrategy` và `StreamAuthService` đã mặc định `client`.
- **Rationale**: Cả ba client đã đăng nhập với `audience` đúng, nên không cần sửa client. Không tin tham số do client gửi.
- **Alternatives considered**: Thêm query `audience` (client giả mạo được, phải sửa 3 repo).

## R3. Bắt buộc ghi phía

- **Decision**: `CreateNotificationData.audience` bắt buộc, kiểu `TokenAudience | null`.
- **Rationale**: Quên ghi là lỗi biên dịch, không âm thầm hiện ở cả hai phía.
- **Alternatives considered**: Tùy chọn, mặc định NULL (nơi tạo mới trong tương lai dễ bị lẫn lại).

## R4. Luồng trực tiếp

- **Decision**: Sự kiện vẫn phát theo người nhận; controller lọc theo `aud` của phiên. Thêm `audience` vào `NotificationResponseDto` để có dữ liệu lọc.
- **Rationale**: Ít thay đổi nhất. Trường này chỉ là thông tin thêm cho client.
- **Alternatives considered**: Tách tên sự kiện theo phía (phải đổi cả nơi phát và nghe).

## R5. Thông báo đẩy

- **Decision**: `NotificationPushService.dispatch` dừng khi `audience` là `cms`. Bỏ `OWNER_PAYOUT`, `BANK_ACCOUNT_CHANGED`, `LOCATION_UNLOCK_REJECTED` khỏi danh sách loại được đẩy, và bỏ phần che nội dung vì không còn loại nào dùng.
- **Rationale**: Chỉ phiên `client` đăng ký được thiết bị FCM. Một chỗ chặn duy nhất đủ cho các loại dùng chung.
- **Alternatives considered**: Bỏ tham số người nhận đẩy ở từng nơi tạo (nhiều chỗ, dễ sót).

## R6. Xếp phía cho dòng cũ

- **Decision**: Migration cập nhật bằng SQL theo loại, `eventKey`, và so người nhận với người đặt của đơn. Không xác định được thì để NULL. Giữ `updatedAt`.
- **Rationale**: `eventKey` có id của đơn; Chủ cơ sở không đặt được phòng của mình nên phép so này rõ ràng. Để NULL giữ hành vi cũ thay vì làm mất thông báo.
- **Alternatives considered**: Không xếp dòng cũ (danh sách vẫn lẫn); dùng vai trò hiện tại của người nhận (sai với Chủ cơ sở tự đặt).

## R7. Đánh dấu đã đọc

- **Decision**: Thông báo của phía kia trả 404 sau khi đã kiểm tra chủ sở hữu (của người khác vẫn 403).
- **Rationale**: Với phía đang dùng, thông báo đó không tồn tại.
- **Alternatives considered**: Cho phép (vô hại nhưng làm phía kia mất dấu chưa đọc).
