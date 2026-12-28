# Quickstart: 016-push-content-target

Cần MySQL local cổng 3306. Bộ live tự tạo schema tạm và xóa khi xong. FCM được thay bằng bản giả, không gửi thật.

```powershell
npm run build
npx eslint "{src,test}/**/*.ts" --max-warnings=0
npm test -- --runInBand
npm run test:e2e -- --runInBand
$env:LIVE_E2E = '1'; npm run test:e2e -- --runInBand uc16; Remove-Item Env:LIVE_E2E
# Toàn bộ bộ live
$env:LIVE_E2E = '1'; npm run test:e2e -- --runInBand; Remove-Item Env:LIVE_E2E
```

`uc01-live-db` gọi server đang chạy: trỏ server và bộ này tới schema tạm đã chạy migration. Bộ `uc02-notifications-live` cần các biến `UC02_MYSQL_*`.

| # | Kịch bản | Kết quả mong đợi |
|---|---|---|
| 1 | Migration `up`, `up`, `down`, `up` trên schema tạm có dòng cũ | Không lỗi, dòng cũ còn nguyên, hai mã trống |
| 2 | Đẩy từng loại được phép | Nội dung theo [contract](contracts/notification-target.md) |
| 3 | Nội dung 600 ký tự có emoji ở chỗ cắt | Còn 500 ký tự, không hỏng |
| 4 | Đơn đi qua mọi sự kiện của US2 kịch bản 1 | Dòng của khách có mã; Chủ cơ sở và Quản trị viên không có |
| 5 | Trả lời câu hỏi | Dòng của người hỏi có `locationId` |

Kiểm tra tay trên máy Android làm cùng `mobile-app`: chạy migration trên schema chính (cần duyệt), thanh toán một đơn, xem thông báo.
