# Research: Gỡ vai trò Chủ cơ sở

## R1. Ẩn địa điểm

- **Decision**: Đặt `isActive = false` cho mọi địa điểm của người đó, và mở rộng `isOwnerInactive`, `OWNER_ACTIVE_SQL` thành "tài khoản không hoạt động hoặc không phải Chủ cơ sở".
- **Rationale**: `isActive` giữ địa điểm tạm ẩn khi được duyệt lại (FR-013). Điều kiện vai trò là lớp chặn thứ hai cho FR-009. Riêng nó không đủ: địa điểm được tạo hoặc bật đúng lúc đang gỡ sẽ tự mở bán khi người đó được duyệt lại, nên cần thêm R9.
- **Alternatives considered**: Chỉ `isActive`: hở khi tạo địa điểm đồng thời. Chỉ điều kiện vai trò: duyệt lại là địa điểm tự mở bán, trái FR-013. Dùng `isLocked`: lẫn với khóa do vi phạm.

## R2. Đồng thời với đặt phòng

- **Decision**: Giao dịch `READ COMMITTED`: khóa dòng tài khoản, lấy id các địa điểm, khóa chúng theo id tăng dần, rồi mới đếm đơn, sau đó mới đếm khoản chi trả, bằng hai truy vấn lần lượt. Ẩn địa điểm theo các id đã khóa.
- **Rationale**: `createBooking` khóa dòng địa điểm ở truy vấn đầu. Đơn vào trước thì đã commit khi ta đếm; đơn vào sau thấy địa điểm đã ẩn. Hủy đơn hoặc chốt khách không đến chỉ khóa đơn, và đóng đơn cùng lúc với tạo khoản chi trả; đếm đơn trước thì luôn thấy một trong hai, đếm ngược lại có thể sót cả hai. Không giao dịch nào khóa địa điểm rồi mới khóa dòng tài khoản, nên không deadlock theo chiều ngược. Khóa theo id vì `tb_location` không có chỉ mục `ownerId`; khóa trực tiếp theo `ownerId` sẽ quét và chờ cả địa điểm của người khác.
- **Alternatives considered**: Khóa dòng tài khoản trong `createBooking`: mọi đơn của một chủ cơ sở phải chờ nhau.

## R3. Đơn chưa kết thúc

- **Decision**: `CREATED`, `PENDING_PAYMENT`, `CONFIRMED`, `CHECKED_IN`, và `NO_SHOW` có `noShowState` khác `CLOSED`; không xét thời điểm kết thúc.
- **Rationale**: Đơn đã qua giờ vẫn cần chủ cơ sở hoặc bộ định thời chốt. Đơn giữ chỗ hết hạn được dọn trong khoảng một phút, Quản trị viên chỉ cần thử lại.
- **Alternatives considered**: Dùng lại `upcoming()` của `AdminBookingService`: bỏ sót đơn đang ở, khách không đến và đơn đã qua giờ.

## R4. Khoản chi trả (Q-01)

- **Decision**: `PROCESSING` luôn chặn. `PENDING`, `FAILED` chỉ chặn khi có dòng `tb_owner_bank_account`. Khoản không chặn giữ nguyên.
- **Rationale**: Quyết định của người dùng. `claim()` từ chối khi chưa có tài khoản nên chặn sẽ không bao giờ gỡ được. Khoản chi trả gắn với `ownerId`, không phụ thuộc vai trò, nên trả được sau nếu người đó được duyệt lại và khai báo.
- **Alternatives considered**: Luôn chặn: người dùng đã loại.

## R5. Hồ sơ và trạng thái đăng ký

- **Decision**: Mọi hồ sơ `APPROVED` của người đó thành `REVOKED`, dùng lại `rejectReason`, `reviewedBy`, `reviewedAt`. `ownerRequestStatus` của tài khoản về `NONE`.
- **Rationale**: Không cần migration. `findActiveByUserId` không còn thấy hồ sơ cũ nên gửi lại được. `NONE` là trạng thái web và ứng dụng đã hiểu, nên biểu mẫu tự hiện lại.
- **Đánh đổi**: Người và thời điểm duyệt ban đầu bị ghi đè, nên số "chủ cơ sở mới" trong báo cáo của tháng họ được duyệt giảm đi (A-05); doanh thu không đổi. Lý do gỡ chỉ được lưu, chưa có API nào trả ra (A-04). Danh sách Chủ cơ sở trên CMS không còn người đã gỡ, họ nằm ở danh sách người dùng với vai trò Khách hàng.
- **Alternatives considered**: Thêm cột riêng: thêm migration cho dữ liệu chưa màn hình nào cần. Thêm `OwnerRequestStatus.REVOKED`: phải sửa cả web và ứng dụng.

## R6. Thông báo

- **Decision**: Dùng `OWNER_APPLICATION_DECIDED`, audience `client`, `eventKey` `owner-role:{userId}:revoked:{tokenVersion mới}`.
- **Rationale**: Loại này đã được đẩy ra điện thoại và mở đúng trang. `tokenVersion` tăng mỗi lần gỡ nên khóa không trùng khi gỡ lần hai. Phải truyền id người dùng làm tham số thứ hai của `stage()`, nếu không điện thoại không nhận được. Nếu còn khoản nợ (Q-01), nội dung nêu số tiền.
- **Alternatives considered**: Loại thông báo mới: phải sửa ba client.

## R7. Yêu cầu mở khóa đang chờ

- **Decision**: Chuyển thành `REJECTED` với lý do cố định, không gửi thông báo riêng.
- **Rationale**: Dòng địa điểm đã bị khóa trước, đúng quy ước của `LocationUnlockRepository`. FR-011 chỉ cho một thông báo.

## R8. Báo lỗi khi bị chặn

- **Decision**: `409` kèm `blockers` cùng cấu trúc với bản xem trước, theo khuôn `ConflictException({ statusCode, error, message, ... })` có sẵn ở `booking.service.ts`.
- **Rationale**: CMS hiện số lượng mà không cần gọi lại.

## R9. Yêu cầu của Chủ cơ sở đến đúng lúc đang gỡ

- **Decision**: `createLocation` khóa dòng tài khoản ở truy vấn đầu và từ chối nếu không còn là Chủ cơ sở. `updateOwnerLocation`, sau khi có khóa địa điểm, đọc lại vai trò (không khóa) và từ chối tương tự. Gửi yêu cầu mở khóa làm như lúc sửa; khai báo tài khoản nhận tiền khóa dòng tài khoản trước như lúc tạo (bổ sung sau review độc lập).
- **Rationale**: Các yêu cầu này đã qua bộ kiểm tra vai trò trước khi việc gỡ commit. Khóa tài khoản lúc tạo giữ đúng thứ tự tài khoản → địa điểm; lúc sửa thì khóa tài khoản sẽ đảo thứ tự và có thể deadlock.
- **Alternatives considered**: Ẩn lại mọi địa điểm khi duyệt hồ sơ: giữ được FR-013 nhưng vẫn hở SC-003 với địa điểm vừa tạo.
