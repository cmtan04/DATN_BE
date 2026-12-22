# Research: 011-srs-alignment

## R1. Đổi tài khoản trong lúc đang chuyển tiền

- **Decision**: Tách làm hai bước. `claim` khóa khoản chi, chép tài khoản hiện tại vào khoản chi rồi chuyển sang `PROCESSING`. Quản trị viên chuyển tiền theo bản sao đó, sau đó `confirm`.
- **Rationale**: Tiền rời ngân hàng giữa lúc xem và lúc bấm xác nhận. Nếu chỉ kiểm tra phiên bản khi xác nhận, hệ thống phát hiện lệch lúc tiền đã đi. Chốt trước thì bản ghi luôn đúng với nơi nhận tiền.
- **Alternatives considered**: Chặn Chủ cơ sở đổi tài khoản khi có khoản đang chuyển — bị loại vì người bỏ dở sẽ khóa Chủ cơ sở vô thời hạn. Kiểm tra phiên bản lúc xác nhận — bị loại vì lý do trên.

## R2. Thứ tự khóa

- **Decision**: `claim` khóa ghi dòng khoản chi, rồi khóa đọc dòng tài khoản. Đổi tài khoản chỉ khóa ghi dòng tài khoản, sau đó mới đọc các khoản `PROCESSING` bằng truy vấn không khóa ở mức `READ COMMITTED`.
- **Rationale**: Hai luồng gặp nhau đúng một khóa nên không thể deadlock. Luồng nào giữ khóa trước thì xong trước, nên bản sao hoặc là toàn bộ dữ liệu cũ hoặc là toàn bộ dữ liệu mới. Nếu `claim` xong trước, luồng đổi tài khoản thấy khoản `PROCESSING` và gửi cảnh báo.
- `claim`, `confirm`, `release` cũng chạy `READ COMMITTED`; truy vấn đầu tiên là truy vấn khóa; mốc thời gian lấy sau khi có khóa.
- Kiểm tra mật khẩu (bcrypt) chạy trước giao dịch để không giữ khóa lâu.
- Lần khai báo đầu tiên chưa có dòng để khóa: chèn trực tiếp; trùng `UNIQUE(ownerId)` thì trả 409.

## R3. Màn hình cũ gửi xác nhận nhầm lần

- **Decision**: `claimVersion` tăng 1 ở mỗi lần `claim`. `confirm` và `release` phải gửi đúng số này.
- **Rationale**: Cùng một người có thể `claim`, trả lại, rồi `claim` lại với tài khoản mới. Tab cũ xác nhận sẽ ghi sai tài khoản nhận tiền nếu chỉ kiểm tra người và trạng thái.

- Gửi lại vì mất phản hồi: `confirm` cùng người (so với `paidBy`), cùng `claimVersion`, cùng mã giao dịch trên khoản `PAID` trả 200. `claim` lặp lại bởi người đang giữ trả bản sao hiện có kèm `resumed: true` và `claimedAt`, không tăng `claimVersion`; giao diện phải cảnh báo rằng khoản này đã được bắt đầu trước đó.

## R4. Khoản bị bỏ dở

- **Decision**: Không tự hết hạn. Chỉ người đang giữ được xử lý; người khác chỉ được khi tài khoản người đó không còn `ACTIVE`.
- **Rationale**: Hệ thống không biết tiền đã đi hay chưa. Tự trả về hàng chờ là mời người thứ hai chuyển lần nữa.
- `release` bắt buộc `notTransferred: true` và lý do. Mỗi lần `claim`, `release`, `confirm` nối thêm một mục vào cột JSON `history` và không bao giờ xóa, để người sau thấy tiền có thể đã đi đâu.
- Cảnh báo đổi tài khoản so sánh nội dung bản sao với tài khoản hiện tại, không so thời gian, và chỉ tính khi `PROCESSING`.

## R5. Chia phí hủy

- **Decision**: `ownerShare = floor(cancellationFee / 2)`. Khoản chi trả được chèn trong giao dịch hủy, `UNIQUE(bookingId)`, chỉ khi `ownerShare > 0`. `ownerId` được chép lúc hủy.
- **Rationale**: Phép làm tròn xuống giữ tổng không đổi. Khóa duy nhất chặn khoản trùng khi hủy lặp.

## R6. Trạng thái giao dịch khi từ chối hoàn tiền

- **Decision**: Đưa payment về `PAID`; `refundStatus` là `REJECTED`. API lịch sử trả thêm `refundRejectReason` và `supportZalo`.
- **Rationale**: Khớp quy ước Q-03 của UC-04 (hủy muộn hoàn 0% vẫn là `PAID`). Client đã đọc `refundStatus`, nên không cần mã trạng thái mới mà client chưa biết.
- Từ chối chỉ đổi `status`. Không dùng `updatePaymentStatus(PAID)`, vì hàm đó ghi lại `paidAt` và chuyển tiền cọc sang kỳ khác.
- Migration đưa các payment đang kẹt `REFUND_PENDING` có yêu cầu `REJECTED` về `PAID`.

## R7. Khung nhận phòng

- **Decision**: Bắt đầu 00:00 giờ Việt Nam của ngày nhận phòng, kết thúc tại `endTime`, hoặc 12:00 ngày trả phòng nếu `endTime` trống. Với đơn theo giờ, ngày nhận phòng suy từ `startTime` theo UTC+7.
- **Rationale**: `startDate` của đơn theo giờ được tính theo múi giờ của máy chủ, có thể lệch một ngày khi máy chủ chạy UTC.

## R8. Báo cáo

- **Decision**: Lấy tổng bằng SQL; gom chuỗi theo ngày trong TypeScript với mốc UTC+7. Chuỗi theo ngày khi kỳ không quá 62 ngày, còn lại theo tháng.
- **Doanh thu Chủ cơ sở**: đơn `COMPLETED` theo `checkedOutAt`, cộng khoản chi trả theo `createdAt`.
- **Doanh thu Quản trị viên**: payment ở trạng thái `PAID`, `REFUND_PENDING` hoặc `REFUNDED` có `paidAt` thuộc kỳ, trừ refund `COMPLETED` theo `processedAt`, trừ khoản chi trả theo `createdAt`. Có thể âm trong một kỳ khi hoàn tiền cho kỳ trước.
- **Tỷ lệ lấp đầy**: đơn theo đêm chiếm các đêm trong `[startDate, endDate)`; đơn theo giờ chiếm ngày bắt đầu; mỗi ngày không quá `quantity`.
- **Dữ liệu cũ thiếu mốc thời gian**: `paidAt` → `tb_payment.createdAt`; `processedAt` → `tb_refund_request.updatedAt`; `checkedOutAt` → `tb_booking.endDate`.
- **Tiền cọc**: `amount` của payment đã thanh toán, rồi `quotedDepositAmount`, rồi 15% tổng tiền.
- **Mốc của trường cũ** (dashboard): `totalBookings`, `completedBookings`, `cancelledBookings`, `statusCounts` đếm đơn tạo trong kỳ. Doanh thu theo mốc tiền nêu trên.
- Địa điểm chỉ có phí hủy vẫn có trong `items`, `bookingCount` bằng 0.
- Cột thời gian do ứng dụng ghi, không dùng `CURRENT_TIMESTAMP`, vì driver đọc theo UTC còn phiên MySQL có thể theo giờ máy.

## R9. Giảm số phòng

- **Decision**: `LocationService.updateLocation` mở giao dịch `READ COMMITTED`; truy vấn đầu tiên khóa ghi dòng địa điểm, cùng khóa với tạo đơn. Số phòng tối thiểu là đỉnh của phép quét trên các đơn chưa kết thúc và chưa hủy, có tính thời gian đệm; không có đơn thì là 1.
- **Rationale**: Giao dịch ở tầng service hiện chạy mức mặc định và đọc không khóa trước, nên sẽ bỏ sót đơn vừa đặt; đặt mức cô lập trong repository không có tác dụng. Tách phép quét trong `computeAvailableRoomsFromData` thành hàm thuần dùng chung; không gọi cả hàm, vì nó cộng đỉnh đơn với mức chặn ngoài cao nhất dù khác ngày, nên sẽ chặn nhầm. Phần chặn ngoài đơn không tính vào mức tối thiểu vì SRS chỉ nói đến phòng có đơn.
- Danh sách địa điểm của Chủ cơ sở đang thiếu `quantity`, giá, `minHours`, `bufferMinutes`, `province`, `district`, `country`. CMS điền mặc định rồi gửi lại khi sửa, nên có thể ghi đè số phòng thành 1. Phải bổ sung các trường này trước khi nới quy tắc giảm phòng.
- Địa chỉ gửi lên thiếu trường (CMS hiện gửi `province: ""`): nếu `fullAddress`, `lat`, `lng` trùng dữ liệu đang lưu thì coi như không đổi địa chỉ, để sửa giá từ màn hình cũ không bị chặn; nếu khác thì trả 400.

## R10. Email

- **Decision**: Sự kiện phát sau commit, một listener gửi email và nuốt lỗi kèm log không chứa dữ liệu nhạy cảm. Nội dung do người dùng nhập phải được escape HTML.

## R11. Thông báo trong giao dịch

- **Decision**: `checkInBooking` và `completeBooking` dùng `dataSource.transaction`, nên gọi `record(manager, …)` rồi `publish(…)` sau commit, như `createBooking`. Không gọi `stage()` ở đó: hàm ấy ghi trên kết nối khác và cần `@Transactional`.
- `stage()` chỉ push cho một người. Khi hủy đơn, push cho Chủ cơ sở về khoản chi trả cần một lần `stage()` riêng.
- `eventKey` trùng sẽ bị bỏ qua, nên dùng: `booking:{id}:checked-in`, `booking:{id}:completed`, `refund:{id}:{status}`, `payout:{id}:created`, `payout:{id}:paid`, `payout:{id}:v{claimVersion}:bank-changed:{changedAt ms}`, `bank-account:{ownerId}:{changedAt ms}`.

## R12. Nối module

- `NotificationDataModule` import `MailModule`; `OwnerModule` import `NotificationDataModule`.
- `BookingModule` đã import `LocationModule`, nên import ngược lại sẽ thành vòng. Phép quét được tách thành hàm thuần, không cần `BookingRepository` trong `LocationModule`.

## Rủi ro đã biết, ngoài phạm vi

- Hoàn tiền cho khách (UC-10.4) vẫn không có bước `claim`: hai Quản trị viên có thể cùng chuyển trước khi một người bấm xác nhận.
