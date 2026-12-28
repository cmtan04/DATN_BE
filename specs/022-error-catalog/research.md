# Research: Danh mục lỗi chung

Khảo sát `src/` ngày 2026-12-24, tại nhánh gốc `origin/develop`: 290 lệnh `new *Exception(` trong 39 tệp, không kể kiểm thử.

## R1. Giữ lớp exception của Nest

- **Decision**: hàm `appError(code, params?, extra?)` trả về đúng lớp Nest theo trạng thái (`NotFoundException`, `ConflictException`...). Không tạo lớp `AppException` riêng.
- **Rationale**: mã hiện có rẽ nhánh theo lớp: `admin-booking.service.ts` bỏ qua `ConflictException`; `bookingProcess.service.ts` phân biệt `NotFoundException` với `BadGatewayException`; `auth.service.ts`, `OTP.service.ts` ném lại `HttpException`. 64 chỗ kiểm thử cũng so theo lớp.
- `extra` nhận dữ liệu kèm trong phản hồi; `cause` nhận lỗi gốc, không trả ra ngoài (webhook PayOS đang dùng).
- 12 lệnh `new HttpException(câu, trạng thái)` sẽ thành lớp con tương ứng và phản hồi có thêm `error`. Đây là khác biệt dự kiến.
- **Alternatives considered**: một lớp `AppException` chung, phải sửa mọi nhánh trên và 64 kiểm thử.

## R2. Danh mục là một hằng TypeScript

- **Decision**: `ERRORS` là object `as const`, mỗi mục `[status, câu]`. Kiểu `ErrorCode = keyof typeof ERRORS`.
- **Rationale**: gõ sai mã thì build lỗi. Không cần thư viện.
- **Alternatives considered**: `nestjs-i18n` (thêm phụ thuộc cho một ngôn ngữ); tệp JSON (mất kiểu); bảng dữ liệu (đổi schema, thêm truy vấn khi lỗi).

## R3. Một filter toàn cục

- **Decision**: `AppExceptionFilter` (`@Catch()`), kế thừa `BaseExceptionFilter`, thay `QueryFailedFilter` và giữ phần che tham số SQL của nó.
- **Rationale**: lỗi của khung không đi qua `appError`: `ParseIntPipe`, đường dẫn không tồn tại, JSON hỏng, tệp quá lớn, giới hạn tần suất, lỗi không lường trước. Filter gán mã theo trạng thái cho những lỗi này. Lớp cha đã xử lý trường hợp phản hồi đã bắt đầu gửi.
- Lớp cha chỉ ghi nhật ký lỗi không phải `HttpException`. Vì vậy filter tự ghi lỗi gốc của lỗi 5xx và lỗi lạ trước khi trả câu chung, không ghi lỗi 4xx; lỗi truy vấn được che tham số trước khi ghi.
- Lỗi không phải `HttpException` nhưng có `statusCode` từ 400 đến 599 (JSON quá lớn là 413, JSON hỏng là 400) giữ trạng thái đó.
- Mã dự phòng dùng cho nhiều trạng thái, nên filter tự dựng phản hồi từ câu trong danh mục và trạng thái gốc, không gọi `appError` và không tạo exception. Ở nhánh này filter tự kiểm tra phản hồi đã bắt đầu gửi chưa (`isHeadersSent`) như lớp cha.
- **Alternatives considered**: hai filter song song, thứ tự chọn khó đoán.

## R4. Lỗi nhập liệu

- **Decision**: `exceptionFactory` cho `ValidationPipe`. `message` vẫn là mảng chuỗi; thêm `errors: [{ field, message }]`. Câu mặc định của `class-validator` được nhận ra bằng các mẫu dưới đây và dịch theo tên quy tắc. Câu khác là câu riêng, giữ nguyên.
  - `<trường> must …`, `<trường> should …`
  - `each value in <trường> must …`, `each value in <trường> should …`
  - `All <trường>'s elements must be unique`
  - `nested property <trường> must be …`, `each value in nested property <trường> must be …`
- Với mục sai trong danh sách, `error.property` là số thứ tự còn câu ghi tên danh sách, nên `<trường>` không được so với `error.property`.
- Giới hạn (nhỏ nhất, lớn nhất, độ dài, số phần tử) lấy từ số trong câu mặc định. `Length` có ba biến thể: ngắn quá, dài quá, sai độ dài.
- Tên trường hiển thị lấy từ một bảng nhãn nhỏ trong cùng tệp cho các trường người dùng tự nhập (email, mật khẩu, họ tên, số điện thoại, số khách...). Trường không có nhãn hiện tên gốc.
- Tùy chọn của `ValidationPipe` được xuất ra một hằng để `main.ts` và E2E dùng chung.
- **Rationale**: có 752 decorator kiểm tra, chỉ 23 cái có câu riêng. Dịch ở một chỗ thay vì sửa từng decorator.
- **Alternatives considered**: thêm `message` vào từng decorator (hơn 700 chỗ, dễ sót).

## R5. Lỗi bên thứ ba và cấu hình

- **Decision**: PayOS giữ ánh xạ lớp và trạng thái hiện có, chỉ đổi câu trả về. Cloudinary và cấu hình thiếu trả câu chung; chi tiết ghi bằng `Logger`.
- **Rationale**: `payos.service.ts`, `cloudinary.service.ts` đang trả `error.message` gốc; `readRequiredEnv` trả tên biến môi trường.

## R6. Rào chặn

- **Decision**: luật ESLint có sẵn `no-restricted-syntax` cấm `new *Exception(` trong `src/`, trừ `src/common/errors/` và kiểm thử.
- **Rationale**: chạy cùng `npm run lint`, báo đúng dòng. `eslint.config.mjs` là tệp bảo vệ nên cần duyệt riêng ở GATE 2.
- Giới hạn: luật không bắt `new Error(...)`; những lỗi này ra ngoài bằng câu chung nhờ filter.
- **Alternatives considered**: kiểm thử Jest quét mã nguồn bằng biểu thức chính quy.

## R7. Tài liệu API

- **Decision**: `ErrorResponseDto` có `code` là enum lấy từ danh mục, gắn một lần bằng `addGlobalResponse` của `DocumentBuilder`.
- **Alternatives considered**: sửa từng `@ApiResponse` lỗi hiện có.

## R8. Lỗi sau khi luồng SSE đã mở

- **Decision**: bọc bước kiểm tra trong luồng ở `notification.controller.ts` bằng `catchError`. Lỗi đã có mã (phiên bị thu hồi) được ném lại nguyên vẹn. Lỗi khác được ghi nhật ký rồi ném `throwError(() => appError('COMMON_INTERNAL'))`; không phát thành sự kiện thường, vì như vậy luồng sẽ không đóng. Phần che tham số SQL được tách thành một hàm dùng chung với filter.
- **Rationale**: Nest ghi thẳng `err.message` vào luồng với trạng thái 200, filter không chạy. Lỗi cơ sở dữ liệu có thể lộ ra. Luồng thanh toán không có bước này.

## Ghi nhận ngoài phạm vi

- PayOS trả 401 hoặc 403 thì backend cũng trả 401 hoặc 403 cho ứng dụng, có thể bị hiểu là hết phiên đăng nhập. FR-010 yêu cầu giữ trạng thái, nên không sửa ở đây.
