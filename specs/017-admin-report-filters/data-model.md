# Data Model: 017-admin-report-filters

Không đổi schema.

## Bộ lọc: `AdminReportQueryDto`

| Trường | Kiểu | Ràng buộc |
|---|---|---|
| `AdminReportQueryDto.fromDate`, `AdminReportQueryDto.toDate`, `AdminReportQueryDto.locationId`, `AdminReportQueryDto.format` | như `ReportQueryDto` | giữ nguyên |
| `AdminReportQueryDto.locationTypeId` | số nguyên, tùy chọn | từ 1 đến `MAX_INT` |
| `AdminReportQueryDto.province` | chuỗi, tùy chọn | cắt khoảng trắng, không rỗng, tối đa 255 ký tự |

Kết hợp bằng "và".

## Trường đọc

| Nguồn | Trường | Dùng cho |
|---|---|---|
| `tb_location` | `id`, `locationTypeId`, `locationAddressId`, `quantity`, `deletedAt` | danh sách id, số địa điểm |
| `tb_location_address` | `province` | lọc, danh sách tỉnh |
| `tb_user_default` | `userRole`, `isEmailVerified`, `createdAt` | `newUsers` |
| `tb_owner_application` | `userId`, `status`, `reviewedAt` | `newOwners` |
