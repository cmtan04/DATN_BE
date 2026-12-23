# Quickstart: 015-host-qa

Cần MySQL local cổng 3306. Bộ live tự tạo schema tạm và xóa khi xong, không đụng schema chính.

```powershell
npm run build
npx eslint "{src,test}/**/*.ts" --max-warnings=0
npm test -- --runInBand
npm run test:e2e -- --runInBand
$env:LIVE_E2E = '1'; npm run test:e2e -- --runInBand uc15; Remove-Item Env:LIVE_E2E
```

| # | Kịch bản | Kết quả mong đợi |
|---|---|---|
| 1 | Khách hỏi, xem không đăng nhập, Chủ cơ sở trả lời, xem lại | Chỉ công khai sau khi trả lời; hai thông báo đúng người |
| 2 | Gửi số điện thoại, email, liên kết ở hỏi và đáp | 400, có lý do |
| 3 | Gửi 4 câu cùng lúc | 3 thành công, 1 trả 409 |
| 4 | Hai lần trả lời đầu cùng lúc | Một thông báo |
| 5 | Vé khi còn 73 giờ, đúng 72 giờ, 71 giờ, đang lưu trú | Ẩn, ẩn, mở, mở |
| 6 | Đơn, khách hàng, báo cáo của Chủ cơ sở ở mọi trạng thái đơn | Chỉ mở theo [data-model](data-model.md) |
| 7 | Chủ cơ sở tìm bằng email và số của khách | Không có kết quả |
| 8 | Quản trị viên ẩn, hiện; Chủ cơ sở sửa câu bị ẩn; trả lời và ẩn cùng lúc | Mất, hiện lại; 409; không mất thay đổi nào |
| 9 | Migration `up`, `down`, `up` trên schema tạm | Không lỗi |
