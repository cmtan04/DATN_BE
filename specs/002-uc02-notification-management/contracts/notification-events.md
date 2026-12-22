# Ma trận sự kiện — UC-02

Danh sách và SSE áp dụng cho người nhận đã xác định ở từng hàng. FCM chỉ áp dụng cho bốn nhóm đã chốt ở Gate 1, trên thiết bị FCM hợp lệ. Recipient lấy từ quan hệ sở hữu đã lưu tại thời điểm quyết định nghiệp vụ, không lấy từ body hay query phía khách.

| Loại | Điều kiện đã commit | Người nhận | Push | Email | Event key gợi ý |
| --- | --- | --- | --- | --- | --- |
| BOOKING_CREATED | Tạo đơn và giữ chỗ thành công | Khách đặt và Chủ cơ sở liên quan | — | — | booking:{id}:created |
| PAYMENT_SUCCEEDED | Thanh toán hợp lệ chuyển sang thành công và đơn được xác nhận | Khách đặt | Có | Giữ email xác nhận hiện hành sau commit | payment:{id}:succeeded |
| HOLD_EXPIRED | Worker lấy được khóa row-skip cho đơn, đơn vẫn đủ điều kiện hết hạn theo cutoff nghiệp vụ hiện hành, rồi được hủy trong transaction riêng | Khách đặt, Chủ cơ sở nhận tín hiệu cập nhật lịch | Khách đặt | — | booking:{id}:expired |
| BOOKING_CANCELLED | Luồng hủy tường minh thành công | Khách đặt, Chủ cơ sở nhận tín hiệu cập nhật lịch | Khách đặt | — | booking:{id}:cancelled |
| REFUND_REQUESTED | Hủy tạo hồ sơ hoàn tiền có tiền hoàn dương và còn chờ xử lý | Admin hoạt động. Với khách, phản ánh trong cùng mục BOOKING_CANCELLED | — | — | refund-request:{id}:pending |
| REVIEW_REPLIED | Chủ cơ sở có quyền tạo phản hồi đầu tiên cho một đánh giá | Tác giả đánh giá | — | — | review:{id}:first-reply |
| OWNER_APPLICATION_SUBMITTED | Hồ sơ mới được lưu qua một trong hai lối UC-01.7 | Admin đủ điều kiện | — | — | owner-application:{id}:submitted |
| OWNER_APPLICATION_DECIDED | Hồ sơ đang chờ chuyển sang chấp thuận hoặc từ chối | Người nộp hồ sơ | Có | Theo UC-09.4 sau | owner-application:{id}:decided |

Khóa duy nhất áp theo người nhận và sự kiện. Trường hợp tạo đơn và các sự kiện làm mới lịch, bản ghi Owner dùng nội dung nghiệp vụ tối thiểu. Gửi FCM của hủy và hết hạn dành cho khách, còn tín hiệu Owner để đồng bộ lịch qua danh sách/SSE. Hồ sơ chờ legacy thiếu applicationId dùng khóa owner-application:legacy:{userId}:decided sau cập nhật có điều kiện từ trạng thái chờ. Hồ sơ nộp lại sau này có applicationId mới. Callback thanh toán thất bại không được ghi là khách tự hủy hay thanh toán thành công. Callback PayOS hợp lệ đến muộn sau khi đơn đóng vẫn phải lưu bằng chứng giao dịch để đối soát. Chỉ phát PAYMENT_SUCCEEDED nếu đơn chuyển hợp lệ sang xác nhận. Nếu luồng hiện tại chưa có xử lý an toàn cho khoản tiền đến muộn, dừng ở cổng thay đổi payment và trình phương án nghiệp vụ riêng. Không bỏ callback hoặc tự đổi quy tắc hoàn tiền.

**Trình tự**. Chuyển trạng thái và ghi lịch sử trong một giao dịch. Sau commit phát event với rowId và dữ liệu định tuyến tối thiểu. Các listener SSE, email và push xử lý độc lập, không mang dữ liệu ngân hàng, token, thông tin chứng từ hoặc lý do riêng tư ra ngoài. Khách có thể đọc dữ liệu chi tiết qua màn hình được ủy quyền. Replay hoặc rollback không phát thêm. Mất kết nối có thể đọc lại lịch sử. Lỗi hoặc tiến trình kết thúc sau commit có thể bỏ lỡ tín hiệu trực tiếp, email hoặc push; lịch sử vẫn được giữ. Không hứa gửi ra nhà cung cấp đúng một lần.

Ngoài phạm vi UC-02. Phát hành vé, check-in/check-out, quyết định giải ngân hoàn tiền, và triển khai giao diện hay deep link ở client.
