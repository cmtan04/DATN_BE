# API Contract — UC-08 (`008-uc08-reports-and-dashboard`)

> Thay đổi ngày 2026-12-22, [contract 011](../../011-srs-alignment/contracts/srs-alignment-api.md) thắng khi khác nội dung dưới đây: công thức doanh thu, tỷ lệ lấp đầy, kỳ báo cáo và `series`.

## Owner Endpoints (`@Role(UserRole.OWNER) @Audience('cms')`)
- `GET /owner/dashboard` — returns `{ totalLocations, activeLocations, totalRooms, totalBookings, completedBookings, cancelledBookings, totalRevenue, occupancyRate }`.
- `GET /owner/reports/revenue` — returns `{ items: [{ locationId, locationName, bookingCount, totalRevenue }], totalBookings, totalRevenue }`.
- `GET /owner/reports/export?format=csv` — returns UTF-8 BOM CSV (`text/csv; charset=utf-8`) with formula-injection neutralization.

## Admin Endpoints (`@Role(UserRole.ADMIN) @Audience('cms')`)
Filters by location type and province, new accounts and `GET /admin/reports/provinces`: see [admin-report-filters-api.md](../../017-admin-report-filters/contracts/admin-report-filters-api.md).
- `GET /admin/dashboard` — returns `{ totalUsers, totalOwners, totalLocations, totalBookings, totalRevenue, pendingQueues: { ownerApplications, refundRequests } }`.
- `GET /admin/reports/overview` — returns `{ items, totalBookings, totalRevenue }`.
- `GET /admin/reports/export?format=csv` — returns UTF-8 BOM CSV (`text/csv; charset=utf-8`).
