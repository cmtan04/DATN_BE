# Quickstart: 017-admin-report-filters

Cần MySQL local cổng 3306. Bộ live tự tạo schema tạm và xóa khi xong, không đụng schema chính.

```powershell
npm run build
npx eslint "{src,test}/**/*.ts" --max-warnings=0
npm test -- --runInBand
npm run test:e2e -- --runInBand
$env:LIVE_E2E = '1'; npm run test:e2e -- --runInBand "uc08|uc13|uc15"; Remove-Item Env:LIVE_E2E
```

| # | Kịch bản | Kết quả mong đợi |
|---|---|---|
| 1 | Khách đăng ký trong kỳ, ngoài kỳ, chưa xác thực, nay là chủ cơ sở; Admin | Chỉ đếm khách đã xác thực trong kỳ, kể cả người nay là chủ cơ sở |
| 2 | Hồ sơ gửi kỳ trước, duyệt kỳ này; hồ sơ bị từ chối; hai hồ sơ cùng người | Tính một lần, ở kỳ duyệt |
| 3 | Lọc loại hình, tỉnh, cả hai, kèm `locationId` | Bằng số tính tay; ba API bằng nhau |
| 4 | Cộng mọi loại hình trong danh sách và phần không thuộc loại nào; tương tự với tỉnh | Bằng khi không lọc |
| 5 | Loại hình hoặc tỉnh không tồn tại | 200, số 0, đủ mốc, CSV một hàng |
| 6 | `locationTypeId=0`, `locationTypeId=a`, `province=` | 400 |
| 7 | Danh sách tỉnh; tài khoản Chủ cơ sở gọi API Admin | Không trùng, có thứ tự; 403 |
| 8 | Địa điểm đã xóa có doanh thu | Có trong doanh thu, không có trong số địa điểm, đơn gần đây, khách gần đây |
