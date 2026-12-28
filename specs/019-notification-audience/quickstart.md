# Quickstart: 019-notification-audience

Cần MySQL local cổng 3306. Bộ live tự tạo schema tạm và xóa khi xong. FCM được thay bằng bản giả.

```powershell
npm run build
npx eslint "{src,test}/**/*.ts" --max-warnings=0
npm test -- --runInBand
npm run test:e2e -- --runInBand
$env:LIVE_E2E = '1'; npm run test:e2e -- --runInBand uc19; Remove-Item Env:LIVE_E2E
# Toàn bộ bộ live
$env:LIVE_E2E = '1'; npm run test:e2e -- --runInBand; Remove-Item Env:LIVE_E2E
```

`uc01-live-db` gọi server đang chạy: trỏ server và bộ này tới schema tạm đã chạy migration. Bộ `uc02-notifications-live` cần các biến `UC02_MYSQL_*`.

| # | Kịch bản | Kết quả mong đợi |
|---|---|---|
| 1 | Migration `up`, `up`, `down`, `up` với dòng cũ của mọi luật trong [data-model.md](data-model.md) | Đúng phía; số dòng, nội dung, `isRead`, `updatedAt` không đổi; dòng không rõ giữ NULL |
| 2 | Tạo từng dòng của bảng "Nơi ghi", đọc bằng token `client` và `cms` | Chỉ phía đúng thấy; thông báo chung thấy ở cả hai |
| 3 | Chủ cơ sở có hơn 100 thông báo mỗi phía | Trang và số chưa đọc đúng theo từng phía |
| 4 | Hai luồng SSE của cùng Chủ cơ sở, khách trả cọc | Chỉ luồng `cms` nhận |
| 5 | Đánh dấu đã đọc thông báo của phía kia | 404, `isRead` không đổi |
| 6 | Chủ cơ sở có thiết bị FCM, tạo thông báo ở hai phía | Chỉ phía `client` được đẩy |
