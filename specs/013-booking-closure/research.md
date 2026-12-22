# Research: Đóng đơn đúng cách

## R1. Khách không đến là trạng thái riêng

- **Decision**: Thêm `BookingStatus.NO_SHOW = 6`; bước xử lý nằm ở cột `noShowState` (`WAITING_GUEST`, `DISPUTED`, `CLOSED`).
- **Rationale**: Báo cáo và lịch sử cần tách khỏi đơn hủy. Ba bước là chi tiết nội bộ, không cần thành ba trạng thái đơn làm vỡ client.
- **Alternatives**: `CANCELLED` kèm lý do: mọi nơi lọc "khác CANCELLED" sẽ coi phòng là trống, sai báo cáo công suất.
- Client cũ: web có giá trị dự phòng ở `statusConfig[...] || {...}`, mobile có nhánh `default` "Không rõ", CMS rơi về `pending`. Không client nào lỗi.

## R2. Khoản chi chỉ tạo khi đã chốt

- **Decision**: `CLOSED` và có người báo (`noShowBy`) thì mới gọi `createOwnerPayout` với phí bằng toàn bộ cọc đã trả.
- **Rationale**: Không bao giờ phải hủy một khoản chi có thể đã được duyệt. `UNIQUE(bookingId)` là lớp chặn cuối.
- **Alternatives**: Tạo ngay rồi giữ lại: phải thêm trạng thái cho khoản chi và chặn ở mọi đường duyệt.

## R3. Đơn cũ không cần xử lý riêng

Đơn quá hạn trước khi phát hành đã qua 24 giờ, nên Chủ cơ sở không báo được, bộ lịch tự đóng với `noShowBy = NULL`, không có khoản chi. Đúng Q-06 mà không cần script dữ liệu. Tự đóng chỉ gửi thông báo trong ứng dụng và đẩy, không gửi email, để tránh gửi hàng loạt cho đơn cũ.

## R4. Giờ trả phòng

Dùng `getCheckInWindow(booking)` cho kiểm tra từng đơn, và `COALESCE(b.endTime, TIMESTAMP(b.endDate, '05:00:00'))` (UTC) trong SQL, giống `report.service.ts` và `location.repository.ts`. Không viết công thức thứ ba.

## R5. Bộ lịch

- **Decision**: Thêm `closeDueBookings()` vào `BookingExpirationScheduler` chạy mỗi phút, có cờ chống chồng lượt riêng. Đọc từng trang 200 đơn; mỗi đơn khóa, đọc lại điều kiện, một giao dịch; lỗi một đơn chỉ ghi log mã đơn.
- Ba nhóm: `CONFIRMED` quá 24 giờ thành `NO_SHOW/WAITING_GUEST`; `NO_SHOW/WAITING_GUEST` có `noShowAt` quá 24 giờ thành `CLOSED`; `CHECKED_IN` quá 24 giờ thành `COMPLETED` với `checkedOutAt` bằng giờ trả phòng đã đặt.
- Mỗi lượt đọc từng trang 200 đơn theo `id > lastId` cho đến hết, nên đơn lỗi không chặn đơn sau.
- Logic nằm ở `BookingClosureService.closeDueBookings`; bộ lịch chỉ gọi, bằng `@Cron` riêng để không chờ các cuộc gọi payOS của `retryPaymentLinkClosures`.

## R6. Quản trị viên hủy

- **Decision**: Tách phần thân của `cancelLocked` để nhận ngữ cảnh người hủy. Quản trị viên: tỷ lệ hoàn 100, không kiểm tra tài khoản, yêu cầu hoàn có `status = NEEDS_BANK_INFO`, `bankName/accountNumber/accountHolder = ''`, `bankBin = NULL`, `needsReview = true`, `adminNote` bằng lý do.
- Ba cột tài khoản là `NOT NULL`; dùng chuỗi rỗng tránh đổi schema bảng hoàn tiền. `BankTransferService` đã từ chối số tài khoản không khớp mẫu bằng `ACCOUNT_INVALID`, nên không thể chuyển tiền tới tài khoản rỗng; thêm test chốt điều này.
- Khách dùng lại endpoint `updateRefundAccount`; endpoint này đưa về `PENDING` và `needsReview = false`.
- Khách tự hủy giữ nguyên hành vi, thêm chặn khi đã qua giờ trả phòng.
- Trạng thái được phép tách riêng. Khách: 0, 1, 2. Quản trị viên: 0, 1, 2, 5 và 6 khi chưa `CLOSED`. Không thêm `NO_SHOW` vào hàm dùng chung `validateBookingCanBeCancelled`. Đường của Quản trị viên trả 409.
- `cancelReason` của khách được cắt còn 500 ký tự khi lưu, vì DTO cũ không giới hạn; `tb_refund_request.reason` giữ nguyên văn.
- Khoản hoàn chưa có tài khoản (`accountNumber = ''`): `cancelBankUpdate` từ chối; `releaseManualRefund` đưa về `NEEDS_BANK_INFO`. `updateRefundStatus` từ chối `REJECTED` khi đơn do Quản trị viên hủy.
- Quản trị viên hủy trả 200 dù chưa đóng được liên kết payOS; bộ lịch hiện có thử lại.
- Đơn `CONFIRMED` mà không có khoản đã trả: từ chối như hiện nay.

## R7. Khóa địa điểm

Bộ lọc hủy trùng với bộ lọc xem trước: trạng thái 0, 1, 2 và chưa qua giờ trả phòng. Khóa và lưu trước, rồi hủy từng đơn, mỗi đơn một giao dịch. Tạo đơn đã khóa dòng địa điểm và từ chối khi `isLocked`, nên sau khi khóa không có đơn mới lọt vào. Đơn hủy lỗi được trả về trong `failed`, Quản trị viên bấm lại được vì đơn đã hủy bị bỏ qua. Hủy hàng loạt không gọi payOS; `retryPaymentLinkClosures` đóng liên kết sau, để yêu cầu không kéo dài hàng phút. Khóa lại địa điểm đã khóa thì không gửi lại thông báo khóa.

Hủy hàng loạt tối đa 200 đơn mỗi lần; phần còn lại trả trong `remaining` để bấm tiếp.

## R8. Chống lợi dụng

| Cách gian | Bị chặn bởi |
|---|---|
| Khách đến, Chủ cơ sở không quét rồi báo không đến | Khách phản hồi, Quản trị viên phân xử |
| Khách đến, Chủ cơ sở im lặng để tránh đánh giá | Tự đóng không chia tiền; khách vẫn phản hồi được để thành đơn hoàn tất |
| Báo hàng loạt, trông chờ khách bỏ lỡ thông báo | Quản trị viên thấy tần suất, khoản này không nằm trong duyệt toàn bộ |
| Cơ sở không đón khách nhưng nhận phòng khống | Quản trị viên hủy được đơn khi chưa hoàn tất và hoàn 100%; đã bấm trả phòng thì không (A-15); Chủ cơ sở không được chia gì từ đơn hoàn tất |
| Cơ sở không đón khách rồi báo không đến | Khách phản hồi, Quản trị viên hủy và hoàn 100% |

Còn lại: khách bỏ lỡ hoặc bỏ qua thông báo và Quản trị viên không để ý tần suất (A-11). Chủ cơ sở xui khách tự hủy tại quầy (A-14).

## R9. Báo cáo

Doanh thu Chủ cơ sở lấy từ bảng khoản chi, nên tự gồm khoản khách không đến. Cần thêm `NO_SHOW` vào phép tính phòng đã bán, bảng đếm trạng thái của Chủ cơ sở, báo cáo và tóm tắt lịch sử của khách.

## R10. Thứ tự khóa

Đơn, rồi yêu cầu hoàn hoặc khoản chi. Giống luồng hủy hiện có, nên không có thứ tự mới.

## R11. Các nơi dùng `BookingStatus`

| Nơi | Kết luận với `NO_SHOW` |
|---|---|
| `booking.repository.ts`, lọc khác `CANCELLED` khi tính phòng trống | Giữ phòng như đơn hoàn tất; thời gian đã qua nên không chặn đơn mới |
| `booking.repository.ts`, đơn hết hạn giữ chỗ; `booking.service.ts`, giới hạn số đơn giữ chỗ | Chỉ trạng thái 0 và 1, không đổi |
| `location.repository.ts`, số phòng tối thiểu | Chỉ đơn chưa kết thúc, không đổi |
| `payment.repository.ts`, tạo thanh toán | Chỉ đơn chờ thanh toán, không đổi |
| `booking.service.ts`, vé QR | Chỉ đơn đã xác nhận hoặc đang ở, không đổi |
| `booking.service.ts`, nhận và trả phòng | `assertNotProcessed` trả 409 |
| `bookingProcess.service.ts`, webhook | Tiền đến muộn được báo đối soát, không đổi |
| `location-review.service.ts` | Chỉ đơn hoàn tất, nên không đánh giá được |
| `owner-booking.service.ts` | Thêm số đếm; lịch vẫn hiện đơn vì phòng đã được giữ |
| `report.service.ts` | Thêm vào phòng đã bán và bảng đếm; doanh thu lấy từ khoản chi |
