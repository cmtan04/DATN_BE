# API Contract: 011-srs-alignment

Mọi endpoint `/owner/*` cần `OWNER` + audience `cms`; `/admin/*` cần `ADMIN` + audience `cms`.

## Mới — Chủ cơ sở

### `GET /owner/bank-account`
`200` → `null` hoặc `{ bankBin, bankName, accountNumberMasked, accountHolder, changedAt }`

### `PUT /owner/bank-account` (giới hạn 10 lượt/phút/IP)
Body: `{ bankBin, accountNumber, accountHolder, currentPassword }`
`200` → như `GET`, thêm `processingPayouts`: số khoản đang chuyển vẫn theo tài khoản cũ.
`400` dữ liệu sai · `403` mật khẩu sai · `409` hai lần khai báo đầu tiên trùng nhau

### `GET /owner/payouts?status&page&limit`
`200` → `{ data: [{ id, bookingCode, locationName, amount, status, accountNumberMasked, transferReference, paidAt, createdAt }], meta, summary: { pendingAmount, processingAmount, paidAmount } }`

## Mới — Quản trị viên

### `GET /admin/payouts?status&page&limit`
Mỗi dòng: `{ id, bookingCode, ownerId, ownerName, ownerEmail, amount, status, hasBankAccount, bankAccountChangedAt, accountNumberMasked, claimVersion, claimedBy, claimedAt, bankAccountChangedSinceClaim, transferReference, paidAt, createdAt }`. `bankAccountChangedSinceClaim` so nội dung bản sao với tài khoản hiện tại, chỉ khi `PROCESSING`, còn lại là `false`.

### `GET /admin/payouts/:id`
Như trên, thêm `bank: { bankBin, bankName, accountNumber, accountHolder } | null`. Số đầy đủ lấy từ bản sao: khi `PROCESSING` chỉ người đang giữ thấy, hoặc mọi Quản trị viên nếu người giữ không còn hoạt động; khi `PAID` mọi Quản trị viên thấy. Kèm `history`, số tài khoản trong đó được che.

### `POST /admin/payouts/:id/claim`
`200` → chi tiết có `bank` và `claimVersion`. Người đang giữ gọi lại nhận cùng kết quả với `resumed: true`.
`404` · `409` khoản không ở `PENDING`, hoặc Chủ cơ sở chưa có tài khoản

### `POST /admin/payouts/:id/confirm`
Body: `{ claimVersion, transferReference }` · `200` → chi tiết
`403` không phải người đang xử lý · `409` sai `claimVersion`, không ở `PROCESSING`, hoặc mã giao dịch đã dùng cho khoản khác. Gửi lại y hệt sau khi thành công trả `200`.

### `POST /admin/payouts/:id/release`
Body: `{ claimVersion, reason, notTransferred: true }` · `200` → chi tiết · lỗi như `confirm`

## Thay đổi

### `POST` nhận phòng (UC-05.2)
Ngoài khung: `400`, thông điệp nêu khung thời gian. Đã nhận, đã hoàn tất hoặc đã hủy: `409`, kèm `processedAt` (null nếu đơn cũ không lưu).

### `POST /booking/complete` (UC-05.3)
Đơn đã hoàn tất hoặc đã hủy: `409` kèm `processedAt`. Đơn chưa nhận phòng: `400`.

### `GET /booking/me`
Mỗi đơn thêm `refundRejectReason: string | null` và `supportZalo: string | null`. Cả hai chỉ có giá trị khi `refundStatus = REJECTED`.

### `PATCH /admin/refunds/:id`
`status = REJECTED` bắt buộc có `adminNote`, nếu thiếu trả `400`. Payment về `PAID`.

### `PATCH /owner/location/:id`
Thêm `address?: { fullAddress, province, district, country, lat, lng }`, cần đủ cả sáu trường, thiếu trả `400`. Ngoại lệ: khối thiếu trường nhưng `fullAddress`, `lat`, `lng` không đổi thì được bỏ qua. Giảm phòng dưới mức cần: `409`, thông điệp nêu số tối thiểu.

### `GET /owner/location`
Mỗi dòng thêm `quantity`, `hourlyPrice`, `nightlyPrice`, `minHours`, `bufferMinutes`; `address` thêm `province`, `district`, `country`.

### `GET /owner/dashboard`, `GET /owner/reports/revenue`
Tham số `fromDate`, `toDate`, `locationId`. Thiếu cả hai ngày: tháng hiện tại. Thiếu một ngày, ngày đảo ngược hoặc dài hơn 366 ngày: `400`.
Giữ mọi trường cũ. Thêm:
- `period: { fromDate, toDate, groupBy: 'day' | 'month' }`
- `completedRevenue`, `cancellationRevenue`; `totalRevenue` là tổng hai số
- dashboard: `statusCounts` theo tên trạng thái, đếm đơn tạo trong kỳ
- `series: [{ date, revenue, occupancyRate }]`, liên tục cả kỳ

`items[].totalRevenue` theo cùng công thức; `items[].bookingCount` là số đơn hoàn tất trong kỳ. Ở báo cáo, `totalBookings` là tổng `items[].bookingCount`; ở dashboard, nó là số đơn tạo trong kỳ.

### `GET /admin/dashboard`, `GET /admin/reports/overview`
Bộ lọc theo loại hình, tỉnh và số tài khoản mới: xem [admin-report-filters-api.md](../../017-admin-report-filters/contracts/admin-report-filters-api.md).

Quy tắc ngày như trên. `totalRevenue` = cọc đã nhận − đã hoàn − phần chia cho Chủ cơ sở. `pendingQueues` thêm `ownerPayouts`. Trong báo cáo, `items[]` theo địa điểm dùng cùng công thức; `bookingCount` là số đơn nhận cọc trong kỳ và `totalBookings` là tổng của chúng.

### `GET /owner/reports/export`, `GET /admin/reports/export`
Giữ cột; số liệu theo công thức mới.

## Ảnh hưởng tới client (làm ở repo tương ứng)

- **CMS**: chưa gửi ngày nên "Tổng doanh thu" đổi từ toàn thời gian sang tháng này, cần thêm bộ lọc kỳ và sửa nhãn. Cần màn chi trả, màn tài khoản nhận tiền; đọc `adminNote` thay cho `rejectReason`.
- **Web, mobile**: hiển thị nhãn "Đã từ chối hoàn tiền", lý do và Zalo; thêm nhãn cho các loại thông báo mới.

## Cấu hình
`SUPPORT_ZALO`: số hoặc đường dẫn Zalo, tùy chọn.
