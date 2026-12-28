# Quickstart: 014-cms-ui-gaps

Cần MySQL local cổng 3306. Bộ live tự tạo schema tạm và xóa khi xong, không đụng schema chính.

```powershell
npm run build
npx eslint "{src,test}/**/*.ts" --max-warnings=0
npm test -- --runInBand
npm run test:e2e -- --runInBand
$env:LIVE_E2E = '1'; npm run test:e2e -- --runInBand uc14; Remove-Item Env:LIVE_E2E
```

| # | Kịch bản | Kết quả mong đợi |
|---|---|---|
| 1 | Sửa, đổi biểu tượng, tắt, bật tiện ích; tải lại | Giá trị được lưu ([contract](contracts/ui-gaps-api.md)) |
| 2 | Đổi sang tên đã có; hai yêu cầu cùng lúc | Chỉ một thành công, còn lại 409 |
| 3 | Xóa tiện ích đang dùng, rồi chưa dùng | 409, rồi 200 |
| 4 | Tắt tiện ích đang dùng, sửa địa điểm không gửi nó, bật lại | Ẩn khi tắt, hiện lại sau khi bật |
| 5 | Tạo địa điểm với mục đã tắt | 400 |
| 6 | 12 khoản hoàn, tìm khoản cũ nhất; sắp theo số tiền qua hai trang | Tìm thấy; không lặp, không sót |
| 7 | Lọc ba trạng thái ở cả hai vai trò; gửi `status=hidden` ở route công khai | Đúng nhóm; route công khai không lộ |
| 8 | Người dùng cũ nhất trước | Thứ tự tăng dần |
| 9 | Ẩn một đánh giá | `reviewCount` giảm ở danh sách, chi tiết, liên quan |
| 10 | Migration `up`, `down`, `up` trên schema tạm | Không lỗi, dữ liệu cũ đang bật |
