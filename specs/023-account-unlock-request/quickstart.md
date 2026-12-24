# Quickstart: 023-account-unlock-request

Cần MySQL local cổng 3306. Bộ live tự tạo schema tạm, chạy migration trong đó và xóa khi xong, không đụng schema chính. SMTP dùng stub.

```powershell
npm run build
npx eslint "{src,test}/**/*.ts" --max-warnings=0
npm test -- --runInBand
npm run test:e2e -- --runInBand
$env:LIVE_E2E = '1'; npm run test:e2e -- --runInBand; Remove-Item Env:LIVE_E2E
```

| # | Kịch bản | Kết quả mong đợi |
|---|---|---|
| 1 | Khóa có lý do; đăng nhập đúng mật khẩu | 401 `AUTH_ACCOUNT_BLOCKED` có `lock`; phiên cũ hết hiệu lực |
| 2 | Sai mật khẩu ở tài khoản bị khóa, tài khoản thường, email không tồn tại; ở cả đăng nhập và gửi yêu cầu | Phản hồi giống hệt nhau, không có `lock` |
| 3 | Khóa không lý do, lý do chỉ có khoảng trắng | 400, tài khoản không đổi |
| 4 | Gửi yêu cầu; gửi thêm; 10 lượt cùng lúc; tài khoản không khóa; lời nhắn trống | 201 không token, mọi Admin có thông báo; 409; đúng một 201; 409; 400 |
| 4b | Đã có thông báo `unlock-request:<cùng id>:created` của địa điểm rồi mới gửi yêu cầu tài khoản | Admin vẫn nhận thông báo mới |
| 4c | Tài khoản bị khóa chưa xác thực email: đăng nhập, gửi yêu cầu | 401 không có `lock`; 401 `AUTH_EMAIL_NOT_VERIFIED` |
| 5 | Admin lọc, tìm, phân trang; `pendingCount`; khách và chủ cơ sở gọi | Đúng thứ tự và số đếm; 403 |
| 6 | Từ chối; từ chối lần nữa; không lý do; đăng nhập; gửi lại | 200 và một email có lý do; 409; 400; thấy lý do từ chối; 201 |
| 7 | Mở khóa khi có yêu cầu chờ; mở khóa lần nữa; khóa lại | `APPROVED`, một email, đăng nhập được; không thông báo, không email; không thấy yêu cầu cũ |
| 8 | Mở khóa cùng lúc với gửi yêu cầu, và cùng lúc với từ chối | Không còn yêu cầu chờ ở tài khoản đã mở; một kết quả, một email |
| 9 | Khóa lại khi đang khóa; tài khoản khóa từ trước tính năng | Giữ lý do đầu; lý do trống được điền, `lockedAt` vẫn trống, yêu cầu đang chờ vẫn thấy |
| 10 | Chuyển sang ngừng hoạt động khi có yêu cầu chờ | `REJECTED`, một email; đăng nhập báo `AUTH_ACCOUNT_INACTIVE` |
| 11 | SMTP lỗi khi mở khóa và từ chối | Kết quả vẫn được lưu |
| 12 | Đặt lại mật khẩu khi bị khóa rồi gửi yêu cầu bằng mật khẩu mới | Vẫn bị khóa; 201 |
| 13 | Mở khóa tài khoản không có yêu cầu | Đăng nhập được, không email |
| 14 | Migration xuống rồi lên, và chạy lại khi đứt giữa chừng | Không lỗi, trạng thái khóa còn nguyên |
| 15 | API hồ sơ của tôi và danh sách người dùng | Không có `lockReason`, `lockedAt` ngoài contract |
