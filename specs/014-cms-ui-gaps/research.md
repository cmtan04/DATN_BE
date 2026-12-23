# Research: 014-cms-ui-gaps

Khảo sát trên `develop` @ `d1cfe83`; client đọc ở `origin/develop` của từng repo ngày 2026-12-23.

## R1. Trả mục đã tắt ở route nào
- **Decision**: Giữ `GET /services` và `GET /locations/location-types`, trả mọi mục kèm `isActive`.
- **Rationale**: Màn danh mục CMS đọc đúng hai route này và cần thấy mục đã tắt để bật lại. Web và mobile đã lọc `isActive !== false` với tiện ích. Chặn thật nằm ở lúc ghi (R3).
- **Alternatives**: Route riêng cho Admin: thêm hai route và phải sửa CMS. Trả khác nhau theo token: khó đoán, dễ sai khi có cache.

## R2. Sửa và xóa tiện ích
- **Decision**: `PATCH` và `DELETE /services/:id` trong `ServiceController`, `ADMIN` + audience `cms`. Đổi tên dùng `lockFirstRow` như lúc tạo. Xóa hẳn dòng.
- **Rationale**: Đúng đường dẫn CMS đang gọi. `tb_service` không có cột xóa mềm và chỉ xóa được khi chưa ai dùng.
- **Alternatives**: `/admin/services`: phải sửa CMS mà không thêm lợi ích.
- Xóa `AdminUpdateServiceDto` vì không nơi nào dùng.

## R3. Gắn mục đã tắt vào địa điểm
- **Decision**: Một hàm chung trong `LocationRepository` cho tạo và sửa: khóa đọc các dòng `tb_service` được yêu cầu (theo `id` tăng dần), từ chối nếu thiếu, hoặc đã tắt mà địa điểm chưa dùng. Loại hình: chỉ kiểm khi tạo hoặc khi đổi sang loại khác.
- **Rationale**: Khóa đọc giữ tới hết giao dịch, còn lệnh xóa khóa ghi rồi mới đếm liên kết, nên không còn liên kết tới tiện ích đã xóa. Thứ tự khóa luôn là địa điểm rồi tiện ích; lệnh xóa không khóa địa điểm nên không khóa chéo.
- **Alternatives**: Khóa ngoại: dữ liệu cũ có thể vi phạm, làm migration lỗi.

## R4. Giữ liên kết tới tiện ích đã tắt khi sửa địa điểm
- **Decision**: Khi sửa có gửi `services`, chỉ xóa các liên kết có trong yêu cầu hoặc trỏ tới tiện ích đang bật; liên kết tới tiện ích đã tắt mà yêu cầu không nhắc tới thì giữ.
- **Rationale**: Chi tiết địa điểm không trả tiện ích đã tắt, nên form của Chủ cơ sở sẽ gửi thiếu. Xóa hết rồi tạo lại sẽ làm mất dữ liệu, bật lại không khôi phục được (FR-008).

## R5. Ẩn tiện ích đã tắt
- **Decision**: Thêm `s.isActive = 1` vào truy vấn chi tiết và vào truy vấn con lọc `serviceIds`.
- **Rationale**: Hai nơi duy nhất đưa tiện ích của địa điểm ra ngoài.

## R6. Danh sách khoản hoàn
- **Decision**: Thêm `search`, `sortBy` (`date` | `amount`), `sortOrder`. Nối thêm `tb_location` qua đơn. Tìm bằng `contains` và `ANY_CASE`; sắp phụ theo `rf.id`.
- **Rationale**: Cùng kiểu tham số với `GET /admin/bookings`, CMS đã có sẵn cách gửi.
- `checkInAt`: tách mốc 14:00 giờ Việt Nam đang nằm trong `calculateRefundPercentage` thành hàm `refundCheckInAt`, dùng ở cả hai nơi để FR-011 không lệch.
- `cancelledAt` lấy từ `tb_booking.cancelledAt`, có thể `null`.

## R7. Lọc trạng thái địa điểm
- **Decision**: `ManagedLocationsQueryDto` kế thừa `GetLocationsQueryDto`, thêm `status`; chỉ `/admin/locations` và `/owner/location` dùng. `locked` = `isLocked`; `hidden` = không khóa và không hoạt động; `active` = không khóa và hoạt động.
- **Rationale**: Khớp cách CMS suy ra trạng thái. Route công khai không có trường này nên `ValidationPipe` (`whitelist`) bỏ nó đi (FR-013).
- `GET /admin/locations` thêm các trường mà `GET /owner/location` đã có.

## R8. Sắp xếp người dùng
- **Decision**: Chỉ thêm `sortOrder`. Giao diện chỉ sắp theo ngày tham gia.

## R9. Số lượt đánh giá
- **Decision**: Một truy vấn `COUNT` gộp theo các `locationId` của trang, cùng cách với `getThumbnails`. Điều kiện giống `recalculateLocationAverageRating`.
- **Rationale**: Không thêm cột phải đồng bộ. Chỉ mục `(locationId, isHidden)` đã có.

## R10. Migration
- **Decision**: `1798502400000-catalog-status`: ba cột mới, có mặc định, kiểm tra `hasColumn` như migration 013. `down` xóa cột.
- **Rationale**: Chỉ thêm cột có mặc định nên bản cũ vẫn chạy được trên schema mới. `down` làm mất trạng thái tắt và biểu tượng.
