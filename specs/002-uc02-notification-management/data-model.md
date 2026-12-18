# Data Model — UC-02

## Thông báo cá nhân — tb_notification

| Trường | Quy tắc |
| --- | --- |
| id, userId | Khóa hiện hành. userId được suy ra từ nghiệp vụ và dùng để đọc/ghi/đẩy |
| title, message, isRead, createdAt, updatedAt, deletedAt | Giữ thuộc tính hiện hành. Bản ghi mới bắt đầu chưa đọc. Bản ghi xóa mềm không nằm trong danh sách và bộ đếm |
| type | VARCHAR(50), NOT NULL. Lịch sử cũ nhận GENERAL. Danh sách loại mới ở hợp đồng sự kiện |
| eventKey | VARCHAR(128), nullable cho lịch sử cũ. Với nguồn UC-02 mới dùng định danh ổn định của chuyển trạng thái |
| UQ_NOTIFICATION_USER_EVENT | UNIQUE(userId, eventKey). Một sự kiện có thể tạo một thông báo cho mỗi người nhận |
| IDX_NOTIFICATION_USER_READ / IDX_NOTIFICATION_USER_CREATED | Dùng các index sẵn có. Giải quyết thứ tự trùng thời gian bằng id giảm dần |

Chỉ giao dịch nghiệp vụ thắng mới tạo thông báo. Các bản ghi đủ điều kiện được ghi cùng giao dịch. Sau commit mới phát ra ngoài, chỉ khi tạo mới. Lỗi trùng chỉ được coi là replay nếu đúng constraint nhận dạng sự kiện. Mark-read chỉ cập nhật bản ghi hiện hành của đúng userId, có điều kiện isRead=false.

## Thiết bị nhận push — tb_user_device_token

| Trường | Quy tắc |
| --- | --- |
| id, userId, platform | Một bản ghi cho một chuỗi token chính xác. userId lấy từ phiên, platform giữ ios/android/web |
| token | Giữ độ dài tối đa 512 và quy tắc trim hiện có. Unique theo chuỗi chính xác phân biệt hoa/thường |
| provider | legacy hoặc fcm. Backfill legacy. Chỉ bản ghi fcm trên iOS/Android đủ điều kiện gửi |
| registrationVersion | Số nguyên dương tăng đơn điệu ở mỗi lần upsert, gồm đăng ký lại cùng tài khoản |
| deletedAt | NULL khi hoạt động. Chỉ set khi đã xác nhận token không hợp lệ và phiên bản vẫn khớp |

Upsert theo unique token phải nguyên tử và trả ảnh chụp cùng giao dịch. Nếu token chuyển sang tài khoản khác, thay chủ sở hữu và tăng version. Đọc lại đúng id/userId/version trước khi gửi. Vô hiệu hóa bằng update có điều kiện theo ba field cùng deletedAt còn NULL. Ghi chẩn đoán dựa trên notificationId, mã lỗi và số lượng, tránh dữ liệu token/người nhận nhạy cảm.

## Bản ghi chuyển trạng thái và phiên

Định danh nguồn dựa trên booking, thanh toán, đánh giá hoặc hồ sơ đã lưu. Khi duyệt, hồ sơ mới dùng applicationId đang chờ trên đường ghi đã có. Với tài khoản chờ duyệt kiểu cũ thiếu hồ sơ, giữ đường cập nhật user mirror có điều kiện, dùng khóa quyết định legacy cho lần chuyển thật. Với một phản hồi đánh giá duy nhất có thể chỉnh sửa, gửi thông báo khi lần đầu có nội dung. Cập nhật phản hồi giữ chức năng hiện hành. Chi tiết tại [ma trận](contracts/notification-events.md).

Các luồng SSE không thêm bảng. Dùng tài khoản và access session đã xác thực, aud theo vai trò và jti để đóng đúng kết nối khi thu hồi.

## Migration và tương thích

Migration additive thêm type/eventKey và provider/registrationVersion. Duy trì các bản ghi cũ bằng giá trị mặc định. Cập nhật so sánh token phân biệt hoa/thường, kiểm tra hiệu lực unique trên MySQL 8 bằng fixture. DDL của MySQL tự commit. Gom các thay đổi của mỗi bảng thành một ALTER TABLE. Trước mỗi ALTER, nhận diện trạng thái trước hoặc sau theo định nghĩa cột, index và collation. Khi chạy lại, bỏ qua nhóm đã ở đúng trạng thái đích, làm tiếp nhóm còn thiếu, dừng rõ ràng nếu schema khác cả hai trạng thái. Dùng cách này cho up và down. Kiểm thử ngừng sau ALTER của bảng đầu rồi chạy lại, dữ liệu cũ phải giữ nguyên. Migration down phải có kiểm tra trước khi đổi collation. Nếu dữ liệu mới có các mã chỉ khác hoa/thường khiến collation cũ không thể phục hồi, báo lỗi rõ trước khi chạy DDL thay vì xóa hoặc gộp dữ liệu. Không ghi đè các migration UC-01. Chạy thử trên DB riêng sau duyệt.
