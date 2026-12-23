# REST và SSE — Hợp đồng UC-02

Phạm vi là hợp đồng backend sau triển khai. Giữ toàn bộ đường dẫn hiện hành. Ghi cả hai biến thể danh sách trong Swagger.

## GET /notifications/me

- *(Từ [019](../../019-notification-audience/contracts/notification-audience.md): danh sách và số chưa đọc chỉ gồm thông báo của phía đang đăng nhập và thông báo chung; có thêm trường `audience`.)*
- Phiên hợp lệ. Dữ liệu lấy theo tài khoản đăng nhập, không nhận userId từ client.
- Bỏ includeUnreadCount hoặc gửi false trả mảng thông báo với mã 200. Gửi true trả đối tượng có items là cùng danh sách và unreadCount là số nguyên không âm. 400 nếu tham số không phải true/false hợp lệ. 401 khi phiên thiếu hoặc không hợp lệ.
- Thông báo gồm id, userId, title, message, isRead, createdAt, updatedAt như hiện hành, thêm type. Không trả eventKey hoặc dữ liệu nội bộ.
- Danh sách mới trước theo createdAt DESC, id DESC. Kết quả rỗng trả [] ở chế độ cũ, hoặc { "items": [], "unreadCount": 0 } ở chế độ mới. Mỗi trang 100 mục, chọn trang bằng `page` (từ 1, sai trả 400). Số chưa đọc là của toàn bộ thông báo, không chỉ trang đang xem.

## PATCH /notifications/:id/read

- Không cần body. Chuyển isRead sang true và trả thông báo với mã 200. Gọi lặp trả mục đã đọc, không giảm bộ đếm thêm.
- id không hợp lệ trả 400, không tồn tại hoặc đã xóa trả 404, thuộc tài khoản khác trả 403. 401 nếu phiên không hợp lệ. Thuộc phía kia (app/web hay CMS) trả 404, xem [019](../../019-notification-audience/contracts/notification-audience.md).
- Client lấy bộ đếm mới qua GET phiên bản includeUnreadCount=true. Có thể làm mới cache danh sách hiện hành.

## PATCH /notifications/read-all

- Đánh dấu tất cả là đã đọc, xem [020](../../020-mark-all-read/contracts/mark-all-read.md).

## GET /notifications/stream/:userId

- Giữ tham số token và định dạng EventSource cũ. Nếu client cung cấp audience=client hoặc cms thì đối chiếu với aud của access token. Không có audience thì áp dụng ma trận role–scope với aud đã ký. Admin chỉ cms, User chỉ client, Owner chấp nhận cả hai. *(Đã thay ở [019](../../019-notification-audience/contracts/notification-audience.md): stream chỉ gửi thông báo của phía trong token và thông báo chung.)*
- 400 với userId hoặc giá trị audience không hợp lệ. 401 với access token sai, hết hạn, bị thu hồi hoặc phiên không hợp lệ. 403 với khác tài khoản, sai role/scope hoặc audience không khớp. Luồng đang mở kết thúc khi session hết hạn hoặc bị thu hồi đúng jti; sự kiện thu hồi toàn tài khoản đóng các luồng của tài khoản đó.
- Mỗi message giữ dạng data là một NotificationResponseDto đã lưu. Thông báo gửi cho Owner để đồng bộ lịch mang loại sự kiện và nội dung vận hành tối thiểu. Không bổ sung dữ liệu đặt phòng của người khác vào đối tượng thông báo.
- Khi nối lại, lấy lại danh sách bằng GET và đối chiếu id nếu message đến đồng thời. Reconnect không phụ thuộc replay của stream. Không đưa credential vào log.

## POST /notifications/device-token

| Trường | Ý nghĩa |
| --- | --- |
| token | Chuỗi hợp lệ, trim, tối đa 512 |
| platform | ios, android hoặc web như hiện hành |
| provider | Tùy chọn, giá trị legacy hoặc fcm. Thiếu được xử lý như legacy |

- Đăng ký vào tài khoản của phiên. Đăng ký lại cùng token cập nhật bản ghi hiện hành, kể cả đã vô hiệu hóa. Giữ 201 và các trường phản hồi hiện hành cho legacy. Với provider=fcm, phản hồi an toàn gồm id, userId, platform, provider, createdAt và updatedAt, không echo token.
- provider=fcm chỉ hợp lệ cho android/ios với phiên client có quyền. Giá trị provider/platform không hỗ trợ trả 400. Phiên không hợp lệ trả 401; scope thiếu quyền trả 403. Đăng ký legacy vẫn tương thích và không nhận push. Backend không phân loại token iOS chỉ bằng platform.
- *(Nội dung push chung đã được thay bằng nội dung thật, xem [016](../../016-push-content-target/contracts/notification-target.md). Phần còn lại vẫn áp dụng.)* Giữ nội dung push chung, dùng notificationId/type để tra dữ liệu với tài khoản hiện hành. Mã hết hiệu lực chỉ bị vô hiệu hóa khi lỗi đúng mã của lần đăng ký đã gửi. Không trả raw credential trong lỗi gửi hay log. Trường token echo legacy giữ đúng hành vi hiện hành cho người đăng ký qua HTTPS, không dùng cho quan sát hệ thống.

Xem [ma trận sự kiện](notification-events.md), [mô hình dữ liệu](../data-model.md) và [hướng dẫn kiểm thử](../quickstart.md).
