# Quickstart: 021-revoke-owner-role

Cần MySQL local cổng 3306. Bộ live tự tạo schema tạm, chạy migration trong đó và xóa khi xong, không đụng schema chính.

```powershell
npm run build
npx eslint "{src,test}/**/*.ts" --max-warnings=0
npm test -- --runInBand
npm run test:e2e -- --runInBand
$env:LIVE_E2E = '1'; npm run test:e2e -- --runInBand; Remove-Item Env:LIVE_E2E
```

Chi tiết phản hồi ở [contracts/owner-revocation-api.md](contracts/owner-revocation-api.md).

| # | Kịch bản | Kết quả mong đợi |
|---|---|---|
| 1 | Gỡ Chủ cơ sở có 2 địa điểm, một cái đang khóa | 200; vai trò Khách hàng, hồ sơ `REVOKED` đủ lý do, người, thời điểm; địa điểm tạm ẩn, cái khóa vẫn khóa |
| 2 | Khách tìm, mở và đặt địa điểm đó; xem trong danh sách đã lưu | Không thấy; 404; hiện là đã đóng |
| 3 | Dùng token cũ (cms, client), refresh cũ, luồng SSE đang mở | 401; luồng đóng |
| 4 | Đăng nhập lại `client`, đặt phòng người khác; đăng nhập `cms` | Đặt được; bị từ chối |
| 5 | Thông báo | Đúng một, audience `client`, có lý do |
| 6 | Lý do trống, khoảng trắng, 501 ký tự; tài khoản Khách hàng, Quản trị viên, không tồn tại; người gọi không phải Quản trị viên | 400; 400; 404; 403 |
| 7 | Lần lượt mỗi trạng thái đơn chưa kết thúc, gồm khách không đến đang chờ và tranh chấp | 409 đúng số lượng, không có gì thay đổi |
| 8 | Đơn hoàn tất, đã hủy, khách không đến đã chốt | Không chặn |
| 9 | Khoản chi trả: đang chuyển; chưa chuyển và thất bại, có và không có tài khoản nhận tiền; đã trả | Chặn; chặn khi có tài khoản, không chặn khi chưa có và khoản nợ còn nguyên; không chặn |
| 10 | Đặt phòng và gỡ cùng lúc, lặp nhiều lần | Không bao giờ vừa gỡ được vừa còn đơn mới |
| 11 | Hai Quản trị viên gỡ cùng lúc | Một 200, một 400, một thông báo |
| 12 | Tài khoản đang bị khóa; không có hồ sơ; không có địa điểm | Đều 200; vẫn bị khóa |
| 13 | Có yêu cầu mở khóa đang chờ | Thành `REJECTED`, hàng đợi trống |
| 14 | Gửi hồ sơ mới, duyệt, xem và bật địa điểm; gỡ lần hai | Hồ sơ cũ vẫn `REVOKED`; địa điểm tạm ẩn cho tới khi bật, cái khóa không bật được; lần hai có thông báo riêng |
| 15 | Đếm đơn, đánh giá, hỏi đáp, chi trả, tài khoản nhận tiền trước và sau khi gỡ | Không đổi |
| 16 | Tạo địa điểm, hoặc bật địa điểm đang ẩn, cùng lúc với gỡ, lặp nhiều lần; rồi duyệt lại | Không địa điểm nào ở trạng thái đang bật; không deadlock |
| 17 | Yêu cầu mở khóa hoặc khai báo tài khoản nhận tiền đang chờ khóa thì vai trò bị gỡ | 403, không ghi gì |
| 18 | Bước tạo thông báo thất bại | 500, không có gì thay đổi, không thu hồi phiên |
