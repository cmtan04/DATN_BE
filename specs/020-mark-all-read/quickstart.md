# Quickstart: 020-mark-all-read

Cần MySQL local cổng 3306. Bộ live tự tạo schema tạm và xóa khi xong.

```powershell
npm run build
npx eslint "{src,test}/**/*.ts" --max-warnings=0
npm test
npm run test:e2e
$env:LIVE_E2E = '1'; npm run test:e2e -- --runInBand uc20; Remove-Item Env:LIVE_E2E
```

| # | Kịch bản | Kết quả mong đợi |
|---|---|---|
| 1 | Chủ cơ sở có 1.000 thông báo `client` chưa đọc, gọi [API](contracts/mark-all-read.md) bằng token `client` | `updated` đúng số dòng; `unreadCount` là 0; dưới 1 giây |
| 2 | Cùng tài khoản có thông báo `cms`, đọc bằng token `cms` | Thông báo `cms` vẫn chưa đọc; thông báo chung đã đọc |
| 3 | Gọi bằng token `cms` | Thông báo `cms` và thông báo chung đã đọc; thông báo `client` không đổi |
| 4 | Người khác có thông báo chưa đọc; có dòng đã xóa mềm và dòng đã đọc | Không dòng nào đổi, kể cả `updatedAt` |
| 5 | Gọi lại | `200 { "updated": 0 }` |
| 6 | Tạo thông báo mới sau khi gọi | Thông báo mới là chưa đọc |
| 7 | Không có token | 401, không dòng nào đổi |
