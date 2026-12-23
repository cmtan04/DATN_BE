# API Contract: 012-auto-refund-payout

Mọi `POST` mới dưới đây trả `200`, không phải `201`, và có mô tả Swagger. `POST /transactions/cancel-booking` giữ `201` như cũ.

`GET /owner/bookings/:bookingCode` che trạng thái hoàn cọc như với khách: `FAILED`, `MANUAL` hiện là `PROCESSING`; `NEEDS_BANK_INFO` giữ nguyên.

`/admin/*` cần `ADMIN` + audience `cms`. Mọi nơi trả số tài khoản đầy đủ đều chỉ dành cho Quản trị viên.

## Dùng chung

### `GET /banks` (công khai)
`200` → `[{ bin, name }]`, chỉ ngân hàng nhận được chuyển khoản, sắp theo tên.

### `GET /admin/transfers/balance`
`200` → `{ configured: boolean, balance: number | null, accountNumberMasked: string | null }`. `balance: null` khi chưa cấu hình hoặc không đọc được.

### `POST /admin/transfers/:id/resolve`
Kết luận tay cho lệnh đã được cảnh báo, sau khi xem trên payOS.
Body `{ outcome: 'SENT', transferReference, note }` hoặc `{ outcome: 'NOT_SENT', note }`; `note` bắt buộc.
`200` → `{ id, status }`. `SENT` hoàn tất khoản nguồn và báo người nhận; `NOT_SENT` đưa khoản nguồn về `FAILED`. · `404` · `409` lệnh đã kết thúc, chưa được cảnh báo, trái với trạng thái payOS (R16), hoặc `transferReference` đã dùng cho khoản khác · `503` không tra được payOS

### `POST /admin/transfers/:id/cancel`
Hủy lệnh chưa từng gửi. `200` → `{ id, status: 'FAILED' }` · `409` lệnh đã gửi hoặc đã kết thúc

## Hoàn cọc

### `GET /admin/refunds/approval-preview`
`200` → `{ ids: number[], fingerprint, count, totalAmount, balance: number | null, configured, remaining, items: [{ id, amount, bankName, accountNumberMasked, accountHolder }], skipped: [{ id, reason }] }`
`skipped.reason`: `BANK_UNKNOWN` | `BANK_UNSUPPORTED` | `ACCOUNT_INVALID`.

### `POST /admin/refunds/approve-all`
Body `{ ids: number[] (1–200, không trùng), fingerprint }`
`200` → `{ approved: number, totalAmount }`
`409` danh sách, số tiền hoặc tài khoản nhận đã đổi, hoặc số dư không đủ (thông điệp nêu số còn thiếu) · `503` kênh chi chưa cấu hình hoặc không đọc được số dư. Mọi lỗi: không khoản nào được duyệt.

### `POST /admin/refunds/:id/approve`
Body `{ fingerprint, bankBin? }`; `fingerprint` lấy từ dòng danh sách, lệch → `409`. `bankBin` chỉ được nhận khi ngân hàng chưa xác định; gửi khi đã xác định → `400`.
`200` → `{ id, status: 'PROCESSING' }`
`400` chưa rõ ngân hàng hoặc số tài khoản không hợp lệ · `404` · `409` không ở `PENDING` / `FAILED` · `503` chưa cấu hình

### `POST /admin/refunds/:id/request-bank-update`
Body `{ reason }` (bắt buộc, ≤ 500) · `200` → `{ id, status: 'NEEDS_BANK_INFO' }` · `404` · `409` không ở `PENDING` / `FAILED`

### `POST /admin/refunds/:id/cancel-bank-update`
`200` → `{ id, status: 'FAILED' }` · `409` không ở `NEEDS_BANK_INFO`

### `POST /admin/refunds/:id/manual-claim`
Giữ yêu cầu trước khi chuyển tay. `200` → chi tiết, gọi lại bởi người đang giữ cho cùng kết quả · `409` không ở `PENDING` / `FAILED` / `NEEDS_BANK_INFO`, hoặc người khác đang giữ

### `POST /admin/refunds/:id/manual-release`
Body `{ notTransferred: true }` · `200` → `{ id, status: 'PENDING' | 'FAILED' }` · `403` không phải người đang giữ · `409` không ở `MANUAL`

### `GET /admin/refunds/:id/transfers`
`200` → `[{ id, attempt, status, amount, bankName, accountNumberMasked, accountHolder, gatewayId, bankReference, recipientName, needsResolution, errorMessage, approvedBy, createdAt, completedAt }]`, mới nhất trước.

### `PATCH /admin/refunds/:id` — thay đổi
`COMPLETED` bắt buộc `transferReference` (≤ 100), thiếu → `400`. `COMPLETED` chỉ nhận từ `MANUAL`, bởi người đang giữ; `REJECTED` nhận từ `PENDING`, `FAILED`, `NEEDS_BANK_INFO`. Trạng thái khác → `409`. `transferReference` đã dùng cho khoản hoàn khác → `409`.

Nhận chuyển tay (`manual-claim`, `claim`) → `409` nếu payOS cho thấy lệnh cũ của khoản đó còn hiệu lực. Không tra được payOS thì vẫn cho nhận, vì đây là đường dự phòng.

### `GET /admin/refunds` — thay đổi
Lọc `status` nhận thêm `PROCESSING`, `MANUAL`, `FAILED`, `NEEDS_BANK_INFO`. Mỗi dòng thêm `bankBin` (đã suy từ tên nếu khớp, hoặc `null`), `fingerprint`, `manualBy`, `transferReference`, `transferError`.

### `PUT /transactions/refund-account` (Khách hàng, giới hạn 10 lượt/phút/IP)
Body `{ bookingCode, bankBin, accountNumber, accountHolder }` · `200` → `{ bookingCode, refundStatus: 'PENDING' }`
`400` dữ liệu sai · `404` không phải đơn của mình · `409` không ở `NEEDS_BANK_INFO`

### `POST /transactions/cancel-booking` — thay đổi
Thêm `bankBin?`. Khi được hoàn tiền: cần `accountNumber`, `accountHolder` và ít nhất một trong `bankBin`, `bankName`. `bankBin` lạ hoặc số tài khoản sai mẫu → `400`, đơn không đổi. Có `bankBin` thì tên ngân hàng lấy theo mã.

### `GET /booking/me` — thay đổi
`refundStatus` trả `PROCESSING` cho `PROCESSING`, `MANUAL` và `FAILED`. Thêm `refundBankUpdateReason: string | null`, chỉ có khi `NEEDS_BANK_INFO`.

## Chi cho Chủ cơ sở

`GET /admin/payouts/approval-preview`, `POST /admin/payouts/approve-all`, `POST /admin/payouts/:id/approve` (body `{ fingerprint }`), `GET /admin/payouts/:id/transfers`: cùng cấu trúc và mã lỗi như hoàn cọc. `skipped.reason`: `NO_BANK_ACCOUNT`. Duyệt khi Chủ cơ sở chưa có tài khoản → `409`.

`claim` nhận thêm từ `FAILED`. `claim`, `confirm`, `release` → `409` khi khoản đang chuyển tự động. `GET /admin/payouts` lọc thêm `FAILED`; mỗi dòng thêm `bankName`, `accountHolder` và `accountNumberMasked` của tài khoản đang khai báo (khi chưa chốt), `automatic: boolean`, `fingerprint` (null khi chưa có tài khoản), `transferError`.

`GET /owner/payouts`: `FAILED` hiển thị là `PENDING`; `summary.pendingAmount` gồm cả `FAILED`; lọc `PENDING` trả cả hai, lọc `FAILED` → `400`.

## Thông báo

| Sự kiện | Người nhận | Kênh |
|---|---|---|
| Hoàn cọc thành công | Khách | Ứng dụng, đẩy, email |
| Cần cập nhật tài khoản | Khách | Ứng dụng, đẩy, email |
| Khách đã cập nhật tài khoản | Khách (email), Quản trị viên (ứng dụng) | |
| Chi thành công | Chủ cơ sở | CMS, không đẩy ([019](../../019-notification-audience/contracts/notification-audience.md)) |
| Lệnh lỗi, treo, lệch dữ liệu, khác tên người nhận | Quản trị viên | Ứng dụng |
