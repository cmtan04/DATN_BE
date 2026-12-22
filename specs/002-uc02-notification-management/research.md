# Research — UC-02 Notification Management

## R1. Một contract cho client cũ và thông tin chưa đọc

**Decision** — Giữ mảng tại GET /notifications/me khi bỏ qua hoặc truyền includeUnreadCount=false. Nếu true, trả { items, unreadCount }. Chỉ chấp nhận giá trị boolean rõ ràng. Sắp xếp createdAt DESC, id DESC và tính tổng chưa đọc từ cùng tập kết quả không phân trang, đã lọc userId và xóa mềm. Mark-read giữ 404/403 và cập nhật có điều kiện theo id, userId, isRead=false.

**Rationale** — Controller đang trả mảng, repository hiện chỉ xếp theo createdAt. Cùng một kết quả đọc tránh lệch bộ đếm khi có ghi đồng thời. Update có điều kiện chỉ thay trạng thái một lần. [Controller](../../src/controllers/notification.controller.ts) · [Repository](../../src/repositories/notification.repository.ts)

**Alternatives considered** — Đổi response mặc định sẽ làm hỏng client cũ. Một truy vấn đếm riêng dễ nhìn thấy snapshot khác. Hai endpoint làm tăng số request cho cùng trạng thái.

## R2. Lịch sử bền vững và gửi sau commit

**Decision** — Ghi thông báo trên cùng giao dịch với thay đổi nguồn qua NotificationService và NotificationRepository có transaction manager tương ứng. Khóa hoặc cập nhật có điều kiện tại chuyển trạng thái để chọn đúng một lần thắng. Khóa duy nhất (userId, eventKey) bảo vệ retry. Chỉ coi là lặp nếu lỗi là duplicate của đúng index đó. Scheduler mỗi lần xử lý một đơn trong transaction riêng, dùng SELECT FOR UPDATE SKIP LOCKED, bỏ qua đơn đang khóa và kiểm tra lại đúng cutoff và trạng thái trước khi nhả slot. Giữ cutoff hiện hành ở UC-02; chênh lệch thời hạn với SRS theo UC-04. Webhook thành công đến muộn vẫn phải lưu bằng chứng thanh toán theo luồng hợp lệ. Không phát thành công nếu không có transition xác nhận hợp lệ. Sau commit, phát sự kiện cho SSE và listener gửi bên ngoài, chỉ với bản ghi mới. Với giao dịch thủ công, phát sau khi callback transaction thành công. Với giao dịch decorator, dùng on-commit hoặc phát sau khi hàm transaction trả về. Nhận diện transaction thật trong test MySQL, không suy luận từ mock.

**Rationale** — Booking tạo giao dịch thủ công, payment/hủy/hết hạn dùng phương thức có transaction. Ghi lịch sử cùng giao dịch giúp reconnect vẫn lấy được thông báo nếu tiến trình kết thúc ngay sau commit. Lời gọi FCM/SMTP ở listener bất đồng bộ được cách ly lỗi, không giữ kết nối DB đang giao dịch. Giữ kênh SSE trạng thái thanh toán riêng. [Booking](../../src/services/booking.service.ts) · [Điều phối booking](../../src/services/bookingProcess.service.ts)

**Alternatives considered** — Chỉ ghi bản ghi trong listener sau commit có khoảng mất lịch sử khi process thoát. Outbox và worker bền vững mới tăng phạm vi và số bảng. Fanout SSE/SMTP/FCM của UC-02 không có cam kết giao đúng một lần hay giao lại sau khi process chết. Lịch sử là nguồn đọc lại. Không tự gửi lại khi không biết nhà cung cấp đã nhận hay chưa.

## R3. Chuyển trạng thái và người nhận

**Decision** — Dùng ma trận [hợp đồng sự kiện](contracts/notification-events.md). Trích người nhận từ dữ liệu đã lưu. Booking tạo, hủy và hết hạn có tín hiệu cho Chủ cơ sở để làm mới lịch. Thanh toán thành công gửi Khách hàng qua danh sách, SSE, push và email xác nhận hiện có. Hủy có yêu cầu hoàn tiền đang chờ thì cập nhật nội dung cho khách và gửi tín hiệu vận hành cho Admin. Phản hồi đầu tiên của một đánh giá tới tác giả. Duyệt hồ sơ tới người nộp, nhận hồ sơ mới tới Admin.

**Rationale** — UC-04.1/04.3 yêu cầu Chủ cơ sở cập nhật lịch, UC-04.4 có thông báo hoàn tiền chờ cho khách và Admin, UC-06.4 gửi tác giả đánh giá, UC-01.7 gửi Admin và UC-09.4 gửi người nộp. Ranh giới Gate 0 chuyển phần email trong UC-02 cho email xác nhận thanh toán hiện có. Việc gửi kết quả quyết định qua SMTP và hoàn thiện nghiệp vụ duyệt hồ sơ thuộc UC-09.4. [Bàn giao](../../docs/task.md) · [Audit backend](../../docs/usecase-audit.md)

**Alternatives considered** — Broadcast chung hoặc lấy người nhận từ client có nguy cơ gửi sang tài khoản khác. Khóa quyết định theo id nguồn và lưu thông báo cho chuyển trạng thái có thật tránh phát notification khi webhook bị lặp hoặc lịch hết hạn chạy trên dữ liệu cũ.

## R4. Web/CMS nhận trực tiếp theo phiên tài khoản

**Decision** — Giữ route SSE và cách xác thực của UC-01. Tại luồng thông báo, kiểm tra subject, access session, jti và phạm vi hợp lệ theo vai trò. Cả hai phạm vi dùng cùng lịch sử cá nhân. Hỗ trợ tham số audience tùy chọn để client đối chiếu khi biết nền tảng. Ngắt theo jti hoặc toàn tài khoản và theo thời điểm access token hết hạn. App bỏ lỡ sự kiện dùng GET để đồng bộ lại. Giữ hành vi của SSE thanh toán và kiểm thử hồi quy.

**Rationale** — StreamAuthService đã kiểm tra chữ ký, blacklist, tài khoản hoạt động và email đã xác minh. NotificationController hiện gọi helper không truyền expectedAudience vì phục vụ cả hai nền tảng. Phân biệt ma trận vai trò và tham số đối chiếu để tiếp tục hỗ trợ URL cũ. Dùng jti xác định ngắt đúng phiên. [StreamAuthService](../../src/common/jwt/stream-auth.service.ts) · [Hợp đồng UC-01](../001-uc01-account-management/contracts/uc01-auth-user-otp.md)

**Alternatives considered** — Đòi một audience cố định làm hỏng một nền tảng. Xây replay log riêng cho SSE không cần thiết khi lịch sử đã lưu và SRS chỉ yêu cầu tải lại danh sách.

## R5. FCM và đổi tài khoản trên cùng thiết bị

**Decision** — Backend chấp nhận provider=fcm cho Android/iOS như hợp đồng mới. Các đăng ký cũ hoặc thiếu provider được đánh dấu legacy và vẫn có thể cập nhật nhưng không đủ điều kiện gửi. Một token chính xác phân biệt hoa/thường, một bản ghi, đăng ký lại dùng atomic upsert, khôi phục deletedAt=NULL và tăng registrationVersion. Gửi và vô hiệu hóa dựa trên id, userId, version và trạng thái hoạt động. Xác nhận điều kiện ngay trước khi gửi. Vô hiệu hóa chỉ với lỗi vĩnh viễn cụ thể của token. Các yêu cầu đã được nhà cung cấp chấp nhận có thể đến muộn, do đó nội dung màn hình khóa là thông báo chung. Khi mở ứng dụng, truy cập dữ liệu theo phiên hiện hành.

**Rationale** — Upsert hiện dùng findOne rồi save và dùng undefined cho deletedAt, tạo cửa sổ race. Android đang lấy mã FCM native. iOS native hiện là APNs nên phải gửi registration token FCM ở đợt mobile. RegistrationVersion ngăn phản hồi lỗi của lần gửi cũ vô hiệu hóa mã vừa đăng ký lại. [Repository](../../src/repositories/notification.repository.ts) · [Expo token native](https://docs.expo.dev/versions/latest/sdk/notifications/#getdevicepushtokenasync) · [Firebase iOS](https://firebase.google.com/docs/cloud-messaging/ios/get-started) · [FCM error codes](https://firebase.google.com/docs/cloud-messaging/error-codes)

**Alternatives considered** — Coi mọi mã là FCM gây gửi nhầm token iOS. Một cổng push mới thay đổi tích hợp đã được duyệt. Định danh theo updatedAt có thể va chạm trong cùng độ phân giải thời gian.

## R6. Khảo sát code và bằng chứng kiểm thử

**Decision** — Dùng index Codebase Memory của worktree để xác định vị trí tái sử dụng. Đối chiếu nguồn vì graph không theo dõi đầy đủ DI, decorator và callback. Xác minh độc lập thiết kế nguồn dữ liệu/giao dịch và thiết kế gửi cạnh tranh trước khi lập hợp đồng.

**Evidence** — Graph nhận diện NotificationController/Service/Repository và StreamAuthService. Trace createMany có OwnerService.notifyOwnerStatusUpdated và listener hồ sơ. Trace sendConfirmationEmailAsync đi từ BookingProcessService.handleWebhook. Trace verifyStreamToken có hai controller đang dùng. BookingService.createBooking được gọi qua BookingController. Phân tích trực tiếp xác nhận luồng reply của Owner, thao tác hủy/hết hạn và cấu trúc danh sách hiện tại.

**Verification** — Jest và Supertest xác nhận hợp đồng, cách ly access token theo phiên, cùng các lỗi nhà cung cấp mô phỏng. MySQL thật ở môi trường kiểm thử xác nhận migration, unique key, khóa chuyển trạng thái, account switch và rollback. Push thật trên Android/iOS là nghiệm thu tích hợp sau khi app dùng token FCM. Repo ghi nhận lỗi full lint có sẵn và script lint mặc định có --fix. Chạy lint toàn repo không tự sửa, báo riêng lỗi baseline và lỗi trên phần thay đổi. Đóng backend theo constitution chỉ khi build và lint toàn repo đạt.
