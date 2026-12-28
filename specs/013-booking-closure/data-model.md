# Data Model: Đóng đơn đúng cách

Không có bảng mới. Tất cả cột mới nằm trên `tb_booking` và cho phép `NULL`.

## `tb_booking`

| Cột | Kiểu | Ràng buộc và ý nghĩa |
|---|---|---|
| `cancelledBy` | int NULL | ID người hủy; khác `userId` nghĩa là Quản trị viên hủy; `NULL` là hệ thống hoặc đơn cũ |
| `cancelReason` | varchar(500) NULL | Bắt buộc khi Quản trị viên hủy |
| `noShowState` | varchar(16) NULL | `WAITING_GUEST`, `DISPUTED`, `CLOSED`; chỉ có khi `status = 6` |
| `noShowAt` | datetime NULL | Lúc vào trạng thái khách không đến; hạn phản hồi là +24 giờ |
| `noShowBy` | int NULL | Chủ cơ sở đã báo; `NULL` là tự đóng, không được chia cọc |
| `arrivalNote` | varchar(500) NULL | Mô tả của khách khi báo đã đến |
| `noShowDecidedBy` | int NULL | Quản trị viên kết luận |
| `noShowDecisionNote` | varchar(500) NULL | Bắt buộc khi kết luận |

`BookingStatus` thêm `NO_SHOW = 6`. Cột `status` là int nên không đổi schema.

## Chuyển trạng thái

| Từ | Sự kiện | Đến | Tiền |
|---|---|---|---|
| `CREATED`, `PENDING_PAYMENT` | Quản trị viên hủy | `CANCELLED` | Không |
| `CONFIRMED`, `CHECKED_IN` | Quản trị viên hủy | `CANCELLED` | Hoàn 100%, không chia |
| `CONFIRMED` | Chủ cơ sở báo, trong 24 giờ sau giờ trả phòng | `NO_SHOW/WAITING_GUEST` | Chưa |
| `CONFIRMED` | Quá 24 giờ sau giờ trả phòng | `NO_SHOW/WAITING_GUEST`, `noShowBy = NULL` | Chưa |
| `NO_SHOW/WAITING_GUEST` | Khách báo đã đến | `NO_SHOW/DISPUTED` | Chưa |
| `NO_SHOW/WAITING_GUEST` | Quá 24 giờ từ `noShowAt` | `NO_SHOW/CLOSED` | Chia 50/50 nếu có `noShowBy` |
| `NO_SHOW/DISPUTED` | Quản trị viên: khách không đến | `NO_SHOW/CLOSED` | Chia 50/50 nếu có `noShowBy` |
| `NO_SHOW/DISPUTED` | Quản trị viên: khách đã ở | `COMPLETED`, `checkedOutAt` = giờ trả phòng đã đặt | Không chia |
| `NO_SHOW/WAITING_GUEST`, `NO_SHOW/DISPUTED` | Quản trị viên hủy | `CANCELLED` | Hoàn 100%, không chia |
| `CHECKED_IN` | Quá 24 giờ sau giờ trả phòng | `COMPLETED`, `checkedOutAt` = giờ trả phòng đã đặt | Không đổi |

Các chuyển trạng thái hiện có (thanh toán, khách hủy trước giờ trả phòng, nhận phòng, trả phòng, hết hạn giữ chỗ) giữ nguyên. Ngoài ra đều bị từ chối.

Khi rời `NO_SHOW`, `noShowState` về `NULL`; `noShowAt`, `noShowBy`, `arrivalNote` giữ lại để truy vết và đếm.

## Migration `1798329600000-booking-closure`

- `up`: thêm 8 cột. Không sửa dữ liệu.
- `down`: từ chối khi còn đơn có `status = 6`; nếu không thì bỏ 8 cột.
