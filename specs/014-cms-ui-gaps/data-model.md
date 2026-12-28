# Data Model: 014-cms-ui-gaps

Không có bảng mới, vẫn 24 bảng.

## Cột mới

| Trường | Kiểu | Ràng buộc |
|---|---|---|
| `tb_service.isActive` | `tinyint` | NOT NULL, mặc định 1 |
| `tb_service.icon` | `varchar(30)` | NULL khi chưa chọn; không nhận `null`; khi gửi: 1–30 ký tự `a-z`, `0-9`, `-` |
| `tb_location_type.isActive` | `tinyint` | NOT NULL, mặc định 1 |

`tb_service.name`: giữ cột 255; đầu vào 1–50 ký tự sau khi bỏ khoảng trắng hai đầu, không trùng khi so chữ thường.

## Quy tắc trạng thái

| Mục | Đang bật | Đã tắt |
|---|---|---|
| Tiện ích | Gắn được, hiện ở chi tiết, khớp bộ lọc | Không gắn mới; ẩn ở chi tiết và bộ lọc; liên kết `tb_location_service` giữ nguyên |
| Loại hình | Chọn được | Không chọn mới; địa điểm đang dùng không đổi |

## Trường suy ra, không lưu

| Trường | Cách tính |
|---|---|
| `reviewCount` | Số `tb_location_review` có `isHidden = 0` và `deletedAt IS NULL` |
| `refund.checkInAt` | Đơn theo giờ: `booking.startTime`. Đơn theo đêm: `booking.startDate` lúc 14:00 giờ Việt Nam |
| Trạng thái địa điểm | `locked` nếu `isLocked`; không thì `active` nếu `isActive`, còn lại `hidden` |

## Migration

`1798502400000-catalog-status`. `up` thêm cột còn thiếu. `down` xóa ba cột, mất trạng thái tắt và biểu tượng.
