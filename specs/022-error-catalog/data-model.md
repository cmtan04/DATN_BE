# Data Model: Danh mục lỗi chung

Không đổi cơ sở dữ liệu.

## Mục lỗi (`ERRORS`)

| Phần | Kiểu | Quy tắc |
|---|---|---|
| mã | khóa của object | `UPPER_SNAKE_CASE`, có tiền tố nhóm, duy nhất |
| trạng thái | số | 400, 401, 403, 404, 409, 413, 429, 500, 502, 503 |
| câu | chuỗi | tiếng Việt có dấu, không trống; chỗ chèn viết `{ten}` |

Nhóm: `COMMON_`, `AUTH_`, `OTP_`, `USER_`, `OWNER_`, `LOCATION_`, `SERVICE_`, `BOOKING_`, `CHECKIN_`, `PAYMENT_`, `REFUND_`, `TRANSFER_`, `PAYOUT_`, `REVIEW_`, `QUESTION_`, `UNLOCK_`, `NOTIFICATION_`, `UPLOAD_`, `REPORT_`.

Hai lỗi dùng chung một mã khi có cùng trạng thái và cùng nghĩa với người dùng. Khác trạng thái thì khác mã.

Ngoại lệ: `COMMON_BAD_REQUEST` và `COMMON_INTERNAL` khi filter dùng làm mã dự phòng thì đi cùng trạng thái gốc.

## Phản hồi lỗi

| Trường | Kiểu | Có từ trước | Ghi chú |
|---|---|---|---|
| `statusCode` | số | có | |
| `error` | chuỗi | có, tùy lỗi | tên HTTP tiếng Anh, giữ cho ứng dụng cũ |
| `message` | chuỗi hoặc mảng chuỗi | có | mảng chỉ với lỗi nhập liệu |
| `code` | mã lỗi | mới | |
| `errors` | `{ field, message }[]` | mới | chỉ với `COMMON_VALIDATION` |
| dữ liệu kèm | tùy lỗi | có | hiện chỉ có `processedAt` |

`field` dùng đường dẫn có chấm, ví dụ `services.0.name`.
