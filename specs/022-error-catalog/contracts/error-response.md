# Contract: Phản hồi lỗi

Áp dụng cho mọi endpoint, gồm cả lỗi khi mở luồng SSE. Khi luồng đã mở, lỗi là sự kiện `error` có `data` là câu tiếng Việt, không có `code`.

## Lỗi nghiệp vụ

```json
{
  "statusCode": 401,
  "error": "Unauthorized",
  "code": "AUTH_INVALID_CREDENTIALS",
  "message": "Email hoặc mật khẩu không chính xác."
}
```

## Lỗi nhập liệu

```json
{
  "statusCode": 400,
  "error": "Bad Request",
  "code": "COMMON_VALIDATION",
  "message": ["Email không đúng định dạng", "Số khách phải là số nguyên"],
  "errors": [
    { "field": "email", "message": "Email không đúng định dạng" },
    { "field": "guestCount", "message": "Số khách phải là số nguyên" }
  ]
}
```

## Lỗi không đi qua danh mục

Filter gán mã theo trạng thái và thay câu gốc:

| Trạng thái | Mã | Nguồn thường gặp |
|---|---|---|
| 400 | `COMMON_BAD_REQUEST` | mã số trên đường dẫn sai, JSON hỏng |
| 401 | `AUTH_REQUIRED` | thiếu phiên đăng nhập |
| 403 | `AUTH_FORBIDDEN` | không đủ quyền |
| 404 | `COMMON_NOT_FOUND` | đường dẫn không tồn tại |
| 413 | `UPLOAD_TOO_LARGE` | tệp hoặc nội dung quá lớn |
| 429 | `COMMON_TOO_MANY_REQUESTS` | giới hạn tần suất |
| 4xx khác | `COMMON_BAD_REQUEST` | giữ trạng thái gốc |
| 5xx và lỗi lạ | `COMMON_INTERNAL` | giữ trạng thái gốc nếu lỗi mang trạng thái HTTP 400–599, còn lại là 500 |

## Quy tắc cho ứng dụng

- Có `code`: hiển thị được `message`. Không có `code`: dùng câu dự phòng của thao tác.
- Rẽ nhánh theo `code`, không so `message`.
- Mã đã phát hành không đổi tên và không đổi trạng thái, trừ hai mã dự phòng `COMMON_BAD_REQUEST` và `COMMON_INTERNAL`. Câu có thể đổi.
