# API Contract: 017-admin-report-filters

Mọi endpoint cần `ADMIN` + audience `cms`. Bổ sung [contract UC-08](../../008-uc08-reports-and-dashboard/contracts/uc08-reports-and-dashboard.md) và [contract 011](../../011-srs-alignment/contracts/srs-alignment-api.md).

## Thay đổi

### `GET /admin/dashboard`, `GET /admin/reports/overview`, `GET /admin/reports/export`

Thêm tham số tùy chọn, kết hợp bằng "và" với `fromDate`, `toDate`, `locationId`:

- `locationTypeId`: số nguyên dương
- `province`: một giá trị lấy từ `GET /admin/reports/provinces`

`400` khi sai định dạng. Không khớp địa điểm nào: `200` với số 0, `series` đủ mốc, CSV chỉ có hàng tiêu đề.

### `GET /admin/dashboard`

Trả thêm:

- `newUsers`: khách mới trong kỳ
- `newOwners`: chủ cơ sở được duyệt trong kỳ

| Theo bộ lọc địa điểm | Không theo |
|---|---|
| `totalLocations`, `totalBookings`, `totalRevenue`, `statusCounts`, `series`, `recentBookings` | `totalUsers`, `totalOwners`, `newUsers`, `newOwners`, `pendingQueues` |

`recentBookings` và các tổng `totalUsers`, `totalOwners`, `totalLocations`, `pendingQueues` vẫn không theo kỳ.

`locationId` trước đây được nhận nhưng bỏ qua ở endpoint này; nay có tác dụng (A-06). `recentBookings` và `recentCustomers` không gồm địa điểm đã xóa, như trước. `newUsers` và `newOwners` có thể cùng chứa một người.

## Mới

### `GET /admin/reports/provinces`

`200` → `["Đà Nẵng", "Hà Nội"]`: tỉnh/thành của các địa điểm chưa xóa, không trùng, xếp theo tên. Không có địa điểm: `[]`.
