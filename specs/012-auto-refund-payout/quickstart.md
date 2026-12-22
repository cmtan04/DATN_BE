# Quickstart: kiểm chứng 012-auto-refund-payout

## Kiểm thử tự động (cổng chi giả lập, không có tiền thật)

```powershell
npm run build
npx eslint "{src,test}/**/*.ts" --max-warnings=0
npm test -- --runInBand
npm run test:e2e -- --runInBand
$env:LIVE_E2E='1'; npx jest --config ./test/jest-e2e.json --runInBand test/uc12-bank-transfer-live-db.e2e-spec.ts
```

Test luôn thay `PAYOUT_GATEWAY` bằng bản giả và đặt `PAYOS_PAYOUT_*` rỗng, nên không thể gọi payOS thật.

| # | Kịch bản | Kết quả cần thấy |
|---|---|---|
| 1 | Duyệt một khoản, cổng báo thành công | Hoàn tất, payment đã hoàn, 1 lệnh, 1 thông báo |
| 2 | 20 Quản trị viên cùng duyệt một khoản | 1 lệnh chi |
| 3 | Cổng nhận lệnh nhưng mất phản hồi | Tra thấy lệnh cũ, tổng số lệnh vẫn là 1 |
| 4 | Dừng sau `SENDING`, chạy lại bộ gửi | Không có lệnh thứ hai |
| 5 | Duyệt toàn bộ khi có khoản mới chen vào | Khoản mới không được duyệt |
| 6 | Tổng tiền đổi, hoặc thiếu số dư | `409`, không khoản nào đổi |
| 7 | Lệnh thất bại, yêu cầu khách sửa, khách sửa, duyệt lại | Lệnh thứ hai đi tới tài khoản mới |
| 8 | Chủ cơ sở đổi tài khoản khi đang chuyển | Lệnh giữ tài khoản cũ |
| 9 | Chuyển tay khi đang chuyển tự động, và ngược lại | `409` |
| 11 | Mất phản hồi, tra không thấy, gửi lại bị báo trùng khóa | Giữ `SENDING`, cảnh báo, không cho duyệt lại |
| 13 | Kết luận "chưa chuyển" khi payOS đang tạm giữ lệnh | `409`, khoản vẫn khóa |
| 14 | Khoản từng lỗi, giữ chuyển tay rồi trả lại | Về lỗi, không lọt vào duyệt toàn bộ |
| 12 | Đổi tài khoản nhận giữa lúc xem và lúc duyệt | `409` |
| 10 | Migration up, down, up trên schema tạm | Đạt |

## Chạy thử tiền thật (người dùng tự làm)

0. **Trước khi điền khóa**: ghi nhận hết các khoản hoàn cọc đã chuyển tay nhưng còn chờ duyệt. Nếu bỏ qua, duyệt toàn bộ sẽ trả lần thứ hai.
   Kiểm tra mã ngân hàng cũ, cả hai số phải bằng 0; khác 0 thì yêu cầu Chủ cơ sở khai báo lại trước khi tiếp tục:

   ```sql
   SELECT (SELECT COUNT(*) FROM tb_owner_bank_account WHERE bankBin IN ('970427','970454','970442','970446','970435','970406','970439','970421','970455','970458')) AS accounts,
          (SELECT COUNT(*) FROM tb_owner_payout WHERE status = 'PROCESSING' AND bankBin IN ('970427','970454','970442','970446','970435','970406','970439','970421','970455','970458')) AS payouts;
   ```
1. Khai báo IP máy chủ trong kênh chuyển tiền trên payOS nếu trang yêu cầu.
   **Không đổi khóa kênh chi** khi còn lệnh đang chạy; câu sau phải trả 0: `SELECT COUNT(*) FROM tb_bank_transfer WHERE status IN ('QUEUED','SENDING','SENT');`. Lệnh của kênh cũ chỉ xử lý tiếp được khi khôi phục khóa cũ.
2. Điền ba biến `PAYOS_PAYOUT_*` vào `.env`, chạy migration, khởi động lại.
3. Mở `GET /admin/transfers/balance` và so với số dư trên payOS.
4. Duyệt **một** khoản nhỏ tới tài khoản của chính mình. Kiểm tra tiền đến, trạng thái chuyển sang hoàn tất trong 2 phút.
5. Trên trang payOS, tìm theo mã `RF-…` và xác nhận chỉ có một lệnh. Chạy `npx ts-node -r tsconfig-paths/register scripts/check-payout-lookup.ts <mã>`: phải tìm thấy đúng một lệnh với mã thật và không lệnh nào với mã bịa. Lệnh này chỉ đọc.
6. Chỉ dùng duyệt toàn bộ sau khi bước 4 và 5 đạt.
