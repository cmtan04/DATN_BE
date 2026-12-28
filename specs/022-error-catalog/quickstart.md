# Quickstart: Kiểm chứng danh mục lỗi

Dạng phản hồi: [contracts/error-response.md](contracts/error-response.md).

## Tự động

```powershell
npm test
npm run test:e2e
npm run lint
npm run build
```

Kết quả mong đợi: tất cả đạt. E2E live cần MySQL ở cổng 3306 và chỉ tạo tài khoản `e2e-*`.

## Gọi thử trên server đang chạy

| Yêu cầu | Mong đợi |
|---|---|
| `POST /auth/sign-in` sai mật khẩu | 401, `AUTH_INVALID_CREDENTIALS` |
| `POST /auth/sign-in` thiếu email | 400, `COMMON_VALIDATION`, `errors[0].field` là `email` |
| `GET` một địa điểm với mã `abc` | 400, `COMMON_BAD_REQUEST` |
| `GET /khong-ton-tai` | 404, `COMMON_NOT_FOUND` |
| Gọi API cần đăng nhập, không có token | 401, `AUTH_REQUIRED` |

## Rào chặn

Thêm tạm `throw new BadRequestException('x')` vào một service rồi chạy lint: phải lỗi ở đúng dòng. Bỏ dòng đó sau khi thử.
