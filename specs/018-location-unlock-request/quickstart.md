# Quickstart: 018-location-unlock-request

Cần MySQL local cổng 3306. Bộ live tự tạo schema tạm, chạy migration trong đó và xóa khi xong, không đụng schema chính.

```powershell
npm run build
npx eslint "{src,test}/**/*.ts" --max-warnings=0
npm test -- --runInBand
npm run test:e2e -- --runInBand
$env:LIVE_E2E = '1'; npm run test:e2e -- --runInBand; Remove-Item Env:LIVE_E2E
```

| # | Kịch bản | Kết quả mong đợi |
|---|---|---|
| 1 | Chủ cơ sở xem địa điểm đang ẩn, bị khóa, của người khác, không tồn tại | Đủ ảnh, video, dịch vụ, lý do khóa; 403; 404 |
| 1b | Mở chi tiết rồi `PATCH` lại đúng dữ liệu đó, có dịch vụ đang tắt, dịch vụ bị ngừng và ảnh cũ ghi `IMAGE` | Dịch vụ, địa chỉ, bộ tệp còn nguyên |
| 2 | Sửa mô tả, giá, ảnh, video, dịch vụ khi bị khóa; bật hoạt động | Lưu được, vẫn khóa; 403 |
| 3 | Khách xem địa điểm bị khóa, danh sách, liên quan; khách gọi API mới | 404, không có trong danh sách, không lộ lý do; 403 |
| 4 | Gửi yêu cầu; gửi thêm; 10 lượt cùng lúc; địa điểm không khóa; lời nhắn trống | 201; 409; đúng một 201; 409; 400 |
| 5 | Admin lọc, tìm, phân trang; `pendingCount` | Đúng thứ tự và số đếm |
| 6 | Từ chối; từ chối lần nữa; không lý do; gửi lại | 200 và một thông báo; 409; 400; 201 |
| 7 | Mở khóa khi có yêu cầu chờ; mở khóa lần nữa; khóa lại | `APPROVED`, một thông báo; không thêm thông báo; chi tiết không còn yêu cầu cũ |
| 8 | Mở khóa cùng lúc với gửi yêu cầu, và cùng lúc với từ chối | Không còn yêu cầu chờ ở địa điểm đã mở; một kết quả duy nhất |
| 9 | Khóa lại khi đang khóa; địa điểm khóa từ trước tính năng | Giữ lý do đầu; lý do trống được điền; vẫn gửi yêu cầu được |
| 10 | `media` chỉ có video, 2 video, video đứng đầu | 400; 400; ảnh bìa là ảnh ở danh sách, liên quan và đơn |
| 10b | Địa điểm cũ chỉ có video; địa điểm cũ có 2 video, sửa giá | Không có ảnh bìa; lưu được |
| 11 | Migration xuống rồi lên, và chạy lại khi đứt giữa chừng | Không lỗi, trạng thái khóa còn nguyên |
