# Quickstart — Xác minh backend UC-02

## Điều kiện

- Chạy trong worktree nhánh 002-uc02-notification-management, sau Gate 2 và khi code/tasks đã được triển khai.
- Dùng Node/NPM theo repo. Chỉ dùng MySQL 8 không phải production, có fixture hai tài khoản và thông báo dữ liệu cũ. Đăng ký thiết bị test không dùng token thật trong unit/E2E mô phỏng. Fixture migration cần thử dừng sau ALTER bảng đầu rồi chạy lại, cả hai bảng về trạng thái đích và dữ liệu cũ vẫn đọc được.
- Xem [contract](contracts/notifications-api.md) để biết request và trạng thái. Xem [ma trận](contracts/notification-events.md) cho người nhận, kênh và khóa sự kiện.
- Chạy migration đã được duyệt trên DB test có giấy phép sử dụng fixture. Dùng cấu hình bí mật của môi trường để bật kiểm thử live. Giữ flag kiểm thử live tắt theo mặc định. Không dùng synchronize để thay migration.

## Chạy sau triển khai

```powershell
npm ci
npm run build
npm test -- --runInBand
npm run test:e2e -- --runInBand
npx eslint "{src,apps,libs,test}/**/*.ts"
npx eslint src/controllers/notification.controller.ts src/repositories/notification.repository.ts src/services/notification.service.ts
# Cấp UC02_MYSQL_USER, UC02_MYSQL_PASSWORD qua cấu hình test.
# Harness chỉ kết nối localhost và tự tạo schema tạm.
$env:UC02_MYSQL_E2E='1'
try {
  npm run test:e2e -- --runInBand test/uc02-notifications-live.e2e-spec.ts
} finally {
  Remove-Item Env:UC02_MYSQL_E2E
}
```

Full lint theo constitution cần có kết quả riêng. npm run lint mặc định dùng --fix, vì vậy chạy kiểm tra toàn repo ở chế độ không sửa như lệnh eslint với cùng glob và bỏ --fix. Ghi lỗi baseline riêng, không sửa ngoài phạm vi hoặc đánh dấu đạt nếu vẫn lỗi. Chỉ đóng backend khi build và lint toàn repo đều qua. Nếu cần sửa tệp cấu hình được bảo vệ, xin duyệt theo quy tắc của repo. Chạy hồi quy auth/booking/payment bằng unit và E2E có sẵn.

## Kịch bản xác minh

Lượt kiểm thử UC-02 ngày 2026-12-18 dùng MySQL 8.0.46/InnoDB trên schema cục bộ tạm. Kết quả REST/SSE được đo với fixture HTTP chạy trên loopback, còn tranh chấp transaction và migration được xác minh trên MySQL.

| Kịch bản | Kết quả |
| --- | --- |
| Client cũ, includeUnreadCount=true/false/giá trị sai, dữ liệu cũ và kết quả rỗng | Duy trì mảng cũ, response mới có count cùng nguồn, query sai trả 400, không thấy dữ liệu người khác |
| Đánh dấu đọc lặp và song song | Chỉ giảm count 1, 403 đối với tài khoản khác, 404 với id không tồn tại hoặc đã xóa |
| SSE Web/CMS với đủ vai trò, session thu hồi, hết hạn và reconnect | Chỉ nhận đúng user/scope. Đóng đúng jti hoặc toàn user theo tín hiệu. GET khôi phục mục đã bỏ lỡ, payment SSE vẫn hoạt động |
| Thành công, rollback, webhook replay và expiry tranh chấp | Ma trận đúng người và kênh. Có 0 mục khi rollback, đúng một mục khi replay. Chỉ một lần nhả slot giữa hai worker. Worker bỏ qua row đang bị khóa và kiểm tra điều kiện ở lượt xử lý sau. Callback đã thu tiền đến muộn giữ bằng chứng và không tạo thông báo thành công nếu đơn không chuyển hợp lệ sang xác nhận. Gửi email sau commit |
| Legacy, fcm iOS/Android, token trùng/sai case, đổi tài khoản và lỗi cũ đến muộn | Legacy không được gửi. Ghi và vô hiệu hóa nguyên tử theo phiên bản, chỉ deactivation đúng token vĩnh viễn. Lỗi FCM/SMTP không làm mất lịch sử |
| Đo latency trong môi trường nghiệm thu | Ghi mẫu, cấu hình và thời gian phản hồi REST trung bình, độ trễ SSE trên các mẫu có commit thành công |

## Nghiệm thu nhận push thật

Backend xác minh adapter với FCM giả lập và ghi rõ giới hạn của bằng chứng. Đợt mobile chạy một thiết bị Android và một thiết bị iOS đã đăng ký registration token FCM qua contract mới. Kích hoạt bốn nhóm được phép với tài khoản test, kiểm tra nhóm còn lại chỉ trong app/SSE, đổi tài khoản rồi kiểm tra luồng mở thông báo theo phiên đang đăng nhập. Ghi kết quả thực tế khi có cấu hình Firebase test và thiết bị, không thay bằng kết quả mock.
