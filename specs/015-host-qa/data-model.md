# Data Model: 015-host-qa

## Bảng mới `tb_location_question`

Kế thừa `BaseEntity` (`id`, `createdAt`, `updatedAt`, `deletedAt`).

| Trường | Kiểu | Ràng buộc |
|---|---|---|
| `tb_location_question.locationId` | `int` | NOT NULL |
| `tb_location_question.userId` | `int` | NOT NULL, người hỏi |
| `tb_location_question.content` | `varchar(500)` | NOT NULL, 1–500 ký tự sau khi bỏ khoảng trắng hai đầu |
| `tb_location_question.answer` | `varchar(1000)` | NULL khi chưa trả lời; khi có: 1–1000 ký tự |
| `tb_location_question.answeredAt` | `datetime` | NULL khi chưa trả lời; lần trả lời đầu, không đổi khi sửa |
| `tb_location_question.isHidden` | `tinyint` | NOT NULL, mặc định 0 |

Chỉ mục: `(locationId, isHidden, answeredAt)` cho trang công khai và danh sách của Chủ cơ sở; `(userId, locationId)` cho giới hạn 3 câu.

## Ai thấy gì

| Trạng thái | Công khai | Người hỏi | Chủ cơ sở | Quản trị viên |
|---|---|---|---|---|
| Chưa trả lời | Không | Có | Có | Có |
| Đã trả lời | Có | Có | Có | Có |
| Bị ẩn | Không | Không | Có, kèm dấu bị ẩn, không sửa được | Có |

## Thông tin liên hệ của đơn (suy ra, không lưu)

| Trạng thái đơn | Mở khi |
|---|---|
| `CONFIRMED` | Còn dưới 72 giờ tới giờ nhận phòng và chưa qua giờ trả phòng |
| `CHECKED_IN` | Luôn mở |
| Còn lại | Không bao giờ |

`contactOpensAt` = giờ nhận phòng (mốc tính mức hoàn) trừ 72 giờ.

## Migration

`1798588800000-location-question`: `up` tạo bảng, `down` xóa bảng và mất hỏi đáp.
