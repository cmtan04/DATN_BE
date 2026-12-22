# Quickstart: 011-srs-alignment

Cần MySQL local cổng 3306. Chạy từ `CODE/be-datn` bằng PowerShell.

```powershell
npm run build
npm test -- --runInBand
npx eslint "{src,test}/**/*.ts" --max-warnings=0
npx jest --config test/jest-e2e.json
$env:LIVE_E2E = "1"; npx jest --config test/jest-e2e.json --testPathPatterns "live"
```

Live test tạo schema riêng và xóa khi xong. PayOS, SMTP và FCM dùng stub.

## Kịch bản phải đạt

1. Nhận phòng: đơn ngày mai bị từ chối; đơn hôm nay được nhận; nhận lại trả `409` kèm giờ trước đó.
2. Doanh thu: đơn 1.000.000đ hoàn tất cộng 850.000đ; đơn hủy trước 30 giờ cộng 37.500đ cho Chủ cơ sở và 37.500đ cho nền tảng.
3. Từ chối hoàn tiền: payment về `PAID`, lịch sử có lý do và Zalo, email được gọi một lần.
4. Địa chỉ: sửa xong tìm được theo địa chỉ mới; một tiện ích không tồn tại làm cả lần lưu bị hủy.
5. Chi trả: 20 Quản trị viên khác nhau `claim` song song cho đúng 1 thành công; một người gọi 20 lần chỉ tăng `claimVersion` một lần.
6. Chi trả: 50 lượt `claim` chạy đua với đổi tài khoản; bản sao luôn trùng trọn bộ với bản cũ hoặc bản mới.
7. Sửa giá bằng đúng payload CMS đang gửi: không lỗi, số phòng và địa chỉ giữ nguyên.
8. Thông báo, email và log không chứa số tài khoản đầy đủ.
9. Báo cáo một năm trên dữ liệu mẫu 5.000 đơn dưới 1 giây.
10. Chi trả: `claim` → đổi tài khoản → `confirm` giữ tài khoản cũ; `claim` → đổi → `release` → `claim` dùng tài khoản mới; `confirm` với `claimVersion` cũ trả `409`.

API: [contracts/srs-alignment-api.md](contracts/srs-alignment-api.md). Trạng thái: [data-model.md](data-model.md).
