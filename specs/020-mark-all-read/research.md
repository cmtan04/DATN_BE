# Research: 020-mark-all-read

## R1. Một câu lệnh cập nhật ở server

- **Decision**: `NotificationRepository.markAllRead` chạy một `UPDATE` cho mọi dòng chưa đọc của người dùng và phía.
- **Rationale**: Đúng với cả thông báo chưa tải về; nguyên tử; gọi lại không đổi gì thêm. `IDX_NOTIFICATION_USER_READ (userId, isRead)` đã có sẵn cho điều kiện này.
- **Alternatives considered**: Client gọi `PATCH /:id/read` cho từng dòng (hàng trăm request, sót trang cũ); gửi danh sách id (dài, vẫn sót).

## R2. Điều kiện phía

- **Decision**: Dùng lại `visibleTo` của repository cho `update()`, và truyền thêm `deletedAt: IsNull()`.
- **Rationale**: Danh sách, bộ đếm và thao tác này dùng chung một quy tắc phía nên không lệch nhau. TypeORM 0.3.30 nhận mảng điều kiện và tạo một câu `UPDATE` duy nhất. Khác với `find()`, `update()` không tự bỏ qua dòng đã xóa mềm. Nếu sau này bật `invalidWhereValuesBehavior` cho DataSource thì phải chạy lại bộ live `uc20`, vì bản này xử lý sai mảng điều kiện khi tùy chọn đó được đặt.
- **Alternatives considered**: Hai câu `UPDATE` (không nguyên tử); `Or(Equal(aud), IsNull())` (viết lại quy tắc phía lần thứ hai); SQL viết tay (không cần).

## R3. Đường dẫn và phản hồi

- **Decision**: `PATCH /notifications/read-all`, không body, trả `200 { "updated": number }`.
- **Rationale**: Cùng kiểu với `PATCH /notifications/:id/read` và không trùng, vì đường dẫn kia có hai đoạn sau `notifications`. Client tải lại danh sách để lấy số chưa đọc, như sau khi đọc từng cái.
- **Alternatives considered**: Trả lại cả danh sách (thừa, client đã có truy vấn đó); trả `204` (không biết đã đổi bao nhiêu).

## R4. Báo cho tab và thiết bị khác

- **Decision**: Không phát sự kiện mới.
- **Rationale**: Đọc từng cái hiện cũng không báo. Danh sách tải lại khi kết nối lại hoặc mở lại.
- **Alternatives considered**: Sự kiện SSE mới (cả 3 client phải hiểu loại tin mới).
