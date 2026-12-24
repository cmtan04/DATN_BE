# Research: 023-account-unlock-request

## R1. Xác minh người gửi

- **Decision**: `POST /auth/unlock-requests` công khai, nhận email, mật khẩu, lời nhắn; dùng chung hàm kiểm tra với đăng nhập và `CredentialThrottle`.
- **Rationale**: Khóa hủy mọi phiên, guard từ chối tài khoản không hoạt động. Màn đăng nhập đã có sẵn email và mật khẩu.
- **Alternatives considered**: Token ngắn hạn trả kèm lỗi đăng nhập (thêm loại token phải bảo vệ và thu hồi); mã OTP qua email (thêm bước, thêm mục đích OTP).
- **Email chưa xác thực**: `signUp` cho phép đặt lại mật khẩu của tài khoản chưa xác thực, nên mật khẩu chưa chứng minh được gì. Đăng nhập trả `AUTH_ACCOUNT_BLOCKED` không có `lock`; gửi yêu cầu trả `AUTH_EMAIL_NOT_VERIFIED`.
- **Giới hạn**: đếm theo IP và theo từng API, nên API mới có 10 lần/phút riêng. Chấp nhận, như các API đăng nhập, đặt lại mật khẩu hiện có.

## R2. Trả lý do khóa

- **Decision**: Lỗi `AUTH_ACCOUNT_BLOCKED` 401 giữ nguyên mã, thêm trường `lock` qua `extra` của `appError`.
- **Rationale**: Nhánh này chạy sau khi so mật khẩu nên không lộ cho người ngoài. Ứng dụng cũ bỏ qua trường lạ.
- **Alternatives considered**: API riêng để xem trạng thái khóa (phải gửi mật khẩu lần nữa).

## R3. Bảng riêng

- **Decision**: Bảng `tb_account_unlock_request`, dùng lại enum `UnlockRequestStatus` và `toUnlockRequest`.
- **Rationale**: Bảng địa điểm bắt buộc `locationId`, `ownerId`, truy vấn luôn nối địa điểm; gộp sẽ phải sửa tính năng đang chạy.
- **Alternatives considered**: Thêm cột loại vào bảng địa điểm và cho phép `locationId` trống.

## R4. Đồng thời

- **Decision**: Gửi, từ chối và đổi trạng thái đều khóa dòng `tb_user_default` trước, rồi mới đọc và ghi yêu cầu; cả ba dùng `READ COMMITTED`. `lockedAt` và `createdAt` được lấy sau khi đã khóa dòng. bcrypt chạy trước khi mở giao dịch, trạng thái khóa được kiểm lại dưới khóa.
- **Rationale**: `updateUserStatus` đã khóa dòng này. Cùng thứ tự nên không deadlock, và không thể còn yêu cầu chờ ở tài khoản đã mở.

## R5. Lần khóa hiện tại

- **Decision**: Yêu cầu mới nhất có `createdAt >= lockedAt`; `lockedAt` trống thì lấy yêu cầu mới nhất. Cả hai mốc do đồng hồ ứng dụng ghi. Khóa lại khi `lockReason` trống chỉ điền lý do, không điền `lockedAt`, để không giấu yêu cầu đang chờ.

## R6. Đổi sang cùng trạng thái

- **Decision**: Trạng thái không đổi thì trả kết quả hiện tại, chỉ điền lý do còn trống; không tăng `tokenVersion`, không thông báo.
- **Rationale**: FR-015. Phiên cũ đã bị hủy từ lần khóa đầu.

## R7. Lý do bắt buộc

- **Decision**: Thay `@IsOptional` bằng `@ValidateIf((o) => o.status === BLOCKED || (o.reason != null && o.reason !== ''))` và thêm `@IsNotEmpty`: bắt buộc khi khóa; trạng thái khác vẫn cho trống nhưng có nhập thì vẫn kiểm kiểu và độ dài.
- **Rationale**: Lỗi 400 theo khuôn `COMMON_VALIDATION`, có tên trường để CMS hiện cạnh ô nhập.

## R8. Email kết quả

- **Decision**: `TransactionEmailService.stage` trong giao dịch; gửi sau khi commit, lỗi chỉ ghi nhật ký, nội dung đã được escape.
- **Rationale**: Có sẵn, đúng yêu cầu lỗi email không hoàn tác. Chỉ gửi khi thật sự có yêu cầu chuyển trạng thái (`affected > 0`).

## R9. Thông báo cho Quản trị viên

- **Decision**: Loại mới `ACCOUNT_UNLOCK_REQUESTED`, `audience: 'cms'`, `eventKey` là `account-unlock-request:${id}:created`. Không dùng tiền tố `unlock-request:` của địa điểm: `(userId, eventKey)` là duy nhất và bản trùng bị bỏ qua lặng lẽ, nên hai yêu cầu cùng `id` sẽ mất một thông báo. Không tạo loại "bị từ chối" vì người bị khóa không đọc được thông báo.

## R10. Dò tài khoản qua thời gian phản hồi

- **Decision**: Không đổi trong tính năng này. Đăng nhập hiện bỏ qua bcrypt khi email không tồn tại; API mới dùng chung hàm nên giống hệt đăng nhập, không mở thêm kênh nào.
