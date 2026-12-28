# Feature Specification: Booking Creation, VietQR Payment, Cancellation, Refund & History (UC-04)

**Feature Branch**: `004-uc04-booking-payment`

**Created**: 2026-12-18

**Status**: Draft

**Input**: User description: "UC-04 (`UC-04.1`–`UC-04.5`) — Đặt phòng & thanh toán VietQR/PayOS (`be-datn`)"

## Clarifications

### Session 2026-12-18

- Q: Phát hành `qrTicketToken` khi thanh toán thành công tại `UC-04.2` hay để sang `UC-05` (`BE-03`)? (Q-01) → A: Defer `qrTicketToken` generation, column, and ticket endpoint to `UC-05` (`BE-03`); `UC-04.2` only confirms booking/payment and dispatches notifications.
- Q: Cơ chế lưu trữ cho Tier-1 Hold-Slot Cache (`TTL = 600s`, `BE-07`) dùng bộ nhớ đệm trong tiến trình hay bổ sung Redis? (Q-02) → A: Use an in-process TTL cache (`600s`, zero new dependencies) for fast Tier-1 pre-check paired with Tier-2 MySQL pessimistic row locking (`SELECT ... FOR UPDATE` + Sweep-Line) as the authoritative zero-overbooking guarantee.
- Q: Trạng thái `TBPayment` khi hủy đơn đã thanh toán sát giờ (`< 24h`, hoàn `0%`, không tạo hồ sơ hoàn tiền): giữ `PAID` hay chuyển `CANCELLED`? (Q-03) → A: Keep `PaymentStatus.PAID` (settled non-refundable deposit) while booking becomes `CANCELLED`, `refundPercentage = 0`, `refundAmount = 0`, and `refundRequestId = null`.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Tạo đơn đặt phòng & Giữ chỗ 10 phút (UC-04.1) (Priority: P1)

Khách hàng đã đăng nhập chọn địa điểm đang hoạt động, hình thức thuê (theo giờ hoặc theo đêm), khung thời gian hợp lệ, số lượng phòng và ghi chú tùy chọn để khởi tạo đơn đặt phòng. Hệ thống tự tính tổng chi phí và tiền cọc 15%, ngăn đặt phòng của chính mình, giữ chỗ tạm thời trong đúng 10 phút không để vượt quá số phòng khả dụng, thông báo thời gian thực cho Khách hàng và Chủ cơ sở, và tự động thu hồi chỗ nếu quá 10 phút chưa thanh toán.

**Why this priority**: Tạo đơn và khóa giữ chỗ chính xác là lõi nghiệp vụ đặt phòng; sai lệch tính giá, tự đặt cơ sở của mình hoặc hết hạn giữ chỗ sai lệch sẽ gây thất thoát tài chính và đặt trùng phòng.

**Independent Test**: Có thể kiểm thử độc lập bằng cách gửi yêu cầu tạo đơn theo giờ và theo đêm (kèm các trường hợp từ chối: địa điểm ngừng hoạt động/bị khóa, tự đặt cơ sở của mình, thời gian quá khứ, hết phòng đồng thời) và kiểm chứng mốc hết hạn 10 phút cùng việc hoàn trả phòng khi quá hạn.

**Acceptance Scenarios**:

1. **Given** khách hàng hợp lệ chọn địa điểm đang hoạt động, không bị khóa, không thuộc sở hữu của mình, với khung thời gian tương lai và số phòng khả dụng đủ đáp ứng, **When** gửi yêu cầu đặt phòng (theo giờ hoặc theo đêm, có thể kèm ghi chú), **Then** hệ thống tạo đơn ở trạng thái mới tạo, tự tính tổng tiền dựa trên biểu giá địa điểm (bỏ qua mọi tổng tiền do client gửi lên), thiết lập thời hạn giữ chỗ 10 phút (`holdExpiresAt`), khóa số phòng tương ứng và thông báo cập nhật cho Khách hàng và Chủ cơ sở.
2. **Given** khách hàng đặt địa điểm do chính mình sở hữu, địa điểm đã ngừng hoạt động hoặc bị khóa, mốc thời gian nằm trong quá khứ, hoặc thời lượng thuê theo giờ nhỏ hơn mức tối thiểu, **When** gửi yêu cầu đặt phòng, **Then** hệ thống từ chối tạo đơn với thông báo lý do rõ ràng và không thay đổi lượng phòng trống.
3. **Given** nhiều yêu cầu đặt phòng đồng thời vượt quá số phòng trống còn lại, **When** hệ thống kiểm soát giữ chỗ hai tầng và thực hiện khóa giao dịch, **Then** chỉ các yêu cầu đủ phòng được chấp nhận; các yêu cầu vượt quá bị từ chối sạch sẽ và toàn bộ thao tác giữ chỗ của yêu cầu thất bại được hoàn tác.
4. **Given** đơn đặt phòng chưa thanh toán đã quá thời hạn giữ chỗ 10 phút, **When** tiến trình thu hồi chỗ hết hạn tự động chạy, **Then** đơn chuyển sang trạng thái đã hủy, giao dịch chưa thanh toán (nếu có) chuyển sang quá hạn, phòng trống được hoàn trả an toàn và hệ thống gửi thông báo hết hạn giữ chỗ tới Khách hàng và tín hiệu làm mới lịch tới Chủ cơ sở.

---

### User Story 2 - Thanh toán cọc trực tuyến qua VietQR & Xử lý Webhook (UC-04.2) (Priority: P1)

Khách hàng thanh toán khoản tiền cọc 15% cho đơn đang còn trong thời hạn giữ chỗ 10 phút thông qua mã VietQR động và theo dõi kết quả theo thời gian thực. Khi cổng thanh toán gửi phản hồi hợp lệ, hệ thống xác nhận đơn đặt phòng an toàn trước các lần gửi lặp đồng thời, ghi nhận đối soát nếu thanh toán đến muộn sau khi đơn đóng, và phát thông báo xác nhận đa kênh.

**Why this priority**: Thanh toán cọc xác thực giao dịch tài chính thực tế; thiếu kiểm tra quá hạn giữ chỗ, lộ thông tin phiên trên luồng theo dõi, hoặc lỗi xử lý webhook song song đều gây rủi ro tài chính trực tiếp.

**Independent Test**: Có thể kiểm thử độc lập bằng cách khởi tạo thanh toán cho đơn còn hạn vs hết hạn 10 phút, kiểm tra luồng theo dõi trạng thái thanh toán theo quyền sở hữu phiên, mô phỏng webhook thành công/thất bại/sai chữ ký/gửi lặp đồng thời (20 request song song), và kiểm chứng trạng thái đơn cùng thông báo sau commit.

**Acceptance Scenarios**:

1. **Given** đơn thuộc về khách hàng, đang ở trạng thái mới tạo hoặc chờ thanh toán và còn trong hạn giữ chỗ 10 phút, **When** khách hàng yêu cầu thanh toán cọc trực tuyến, **Then** hệ thống chuyển đơn sang chờ thanh toán, tạo giao dịch cọc 15% ở trạng thái chưa thanh toán, tách biệt hoàn toàn giao dịch cơ sở dữ liệu với lời gọi cổng thanh toán ngoài, và trả về thông tin mã VietQR cùng mã giao dịch và thời điểm hết hạn giữ chỗ.
2. **Given** đơn đã vượt quá thời hạn giữ chỗ 10 phút (kể cả khi tiến trình nền chưa kịp quét) hoặc đã bị hủy/xác nhận, **When** khách hàng yêu cầu khởi tạo thanh toán, **Then** hệ thống từ chối ngay lập tức và thông báo đơn đã quá hạn giữ chỗ trước khi gọi cổng thanh toán ngoài.
3. **Given** cổng thanh toán gửi webhook xác nhận chữ ký hợp lệ cho giao dịch đang chờ thanh toán, **When** giao dịch thành công, **Then** giao dịch chuyển sang đã thanh toán, đơn chuyển sang đã xác nhận, sự kiện xác nhận thanh toán được phát ra để gửi thông báo trong ứng dụng, email xác nhận và push notification sau commit, đồng thời luồng theo dõi trạng thái thanh toán cập nhật tức thì cho đúng chủ sở hữu.
4. **Given** cổng thanh toán gửi nhiều webhook trùng lặp đồng thời cho cùng một sự kiện giao dịch, hoặc gửi webhook với chữ ký không hợp lệ, **When** hệ thống tiếp nhận phản hồi, **Then** chữ ký sai bị từ chối; webhook trùng lặp đồng thời được nhận diện idempotent và trả kết quả thành công không gây lỗi hệ thống; webhook thành công đến muộn sau khi đơn đã đóng được ghi nhận và tự tạo yêu cầu hoàn 100% mà không làm sai lệch trạng thái đơn đã đóng.

---

### User Story 3 - Hủy đặt phòng & Hoàn tiền theo chính sách (UC-04.3 & UC-04.4) (Priority: P2)

Khách hàng hủy đơn đặt phòng thuộc sở hữu của mình khi đơn chưa bị hủy, chưa nhận phòng và chưa hoàn tất. Với đơn chưa thanh toán, hệ thống đóng liên kết thanh toán (nếu có) và giải phóng phòng ngay. Với đơn đã thanh toán cọc, hệ thống tính tỷ lệ hoàn tiền theo khoảng thời gian từ hiện tại đến mốc nhận phòng thực tế trên số tiền cọc 15% đã thanh toán, chỉ thu thập thông tin ngân hàng và tạo hồ sơ hoàn tiền khi mức hoàn lớn hơn 0%.

**Why this priority**: Hủy đơn và tính tiền hoàn đúng chính sách bảo vệ quyền lợi khách hàng, ngăn chi hoàn sai trên 100% giá trị đơn thay vì 15% tiền cọc đã đóng, và tránh tạo hồ sơ hoàn tiền rỗng 0%.

**Independent Test**: Có thể kiểm thử độc lập bằng cách hủy đơn chưa thanh toán, hủy đơn đã thanh toán ở 3 mốc thời gian (>= 72 giờ -> 100% tiền cọc, 24–72 giờ -> 50% tiền cọc, < 24 giờ -> 0% không cần thông tin ngân hàng và không sinh hồ sơ hoàn tiền), và thử hủy đơn đã hoàn tất hoặc của người khác.

**Acceptance Scenarios**:

1. **Given** đơn chưa thanh toán thuộc sở hữu của khách hàng và đang chờ thanh toán hoặc mới tạo, **When** khách hàng xác nhận hủy đơn, **Then** hệ thống đóng liên kết thanh toán ngoài (nếu có), chuyển đơn sang đã hủy, giao dịch sang đã hủy, hoàn trả phòng trống ngay lập tức và thông báo cho Khách hàng cùng Chủ cơ sở.
2. **Given** đơn đã thanh toán cọc 15% có thời điểm nhận phòng còn từ 24 giờ trở lên (theo giờ nhận phòng thực tế đối với thuê theo giờ, hoặc giờ nhận phòng chuẩn 14:00 GMT+7 đối với thuê theo đêm) và khách hàng cung cấp đầy đủ thông tin ngân hàng thụ hưởng, **When** khách hàng xác nhận hủy đơn, **Then** hệ thống tính hoàn tiền `100%` (nếu `>= 72 giờ`) hoặc `50%` (nếu `>= 24 giờ` và `< 72 giờ`) trên **số tiền cọc đã thanh toán**, tạo một hồ sơ yêu cầu hoàn tiền ở trạng thái chờ duyệt, chuyển giao dịch sang chờ hoàn tiền, hủy đơn, hoàn trả phòng trống và thông báo cho Khách hàng, Chủ cơ sở và Quản trị viên.
3. **Given** đơn đã thanh toán cọc 15% có thời điểm nhận phòng còn dưới 24 giờ (`0%` hoàn tiền), **When** khách hàng xác nhận hủy đơn kể cả khi không nhập thông tin ngân hàng, **Then** hệ thống vẫn cho phép hủy đơn, hoàn trả phòng trống, tính `refundPercentage = 0`, `refundAmount = 0`, không tạo hồ sơ yêu cầu hoàn tiền, thông báo rõ mức hoàn `0%` và giữ nguyên bản ghi giao dịch phù hợp theo quy ước thanh toán.
4. **Given** đơn không thuộc khách hàng, hoặc đã ở trạng thái đã hủy, đã nhận phòng hoặc đã hoàn tất, **When** khách hàng yêu cầu hủy đơn, **Then** hệ thống từ chối thao tác hủy với thông báo trạng thái rõ ràng.

---

### User Story 4 - Xem lịch sử đặt phòng đầy đủ trạng thái (UC-04.5) (Priority: P3)

Khách hàng truy cập lịch sử đặt phòng cá nhân để xem danh sách đơn theo thứ tự mới nhất trước, lọc chính xác mọi trạng thái (bao gồm đơn mới tạo và chờ thanh toán), xem số lượng tổng hợp chính xác ở từng nhóm trạng thái, cũng như nắm được hạn giữ chỗ và trạng thái thanh toán/hoàn tiền của từng đơn để thực hiện hành động tiếp theo.

**Why this priority**: Lịch sử đặt phòng là điểm vào cho thanh toán tiếp, hủy đơn và theo dõi hoàn tiền; lỗi bỏ sót trạng thái `0`/`1` hoặc thiếu trạng thái thanh toán/hoàn tiền khiến khách hàng không thể quản lý đơn đang chờ thanh toán hoặc đang chờ hoàn tiền.

**Independent Test**: Có thể kiểm thử độc lập bằng cách tạo dữ liệu đơn ở đủ các trạng thái (`CREATED`, `PENDING_PAYMENT`, `CONFIRMED`, `CANCELLED`, `COMPLETED`) kèm giao dịch thanh toán và yêu cầu hoàn tiền, sau đó truy vấn danh sách với bộ lọc từng trạng thái và không bộ lọc.

**Acceptance Scenarios**:

1. **Given** khách hàng có các đơn ở nhiều trạng thái gồm cả mới tạo (`0`) và chờ thanh toán (`1`), **When** truy vấn lịch sử đặt phòng có hoặc không có tham số lọc `status=0` hoặc `status=1`, **Then** hệ thống lọc chính xác cả trạng thái `0` và `1`, và thống kê `summary.allCount` đếm đủ tất cả đơn không bỏ sót trạng thái `0` hoặc `1`.
2. **Given** khách hàng có đơn kèm bản ghi thanh toán và (nếu có) yêu cầu hoàn tiền, **When** xem danh sách lịch sử đặt phòng, **Then** mỗi mục đơn hiển thị kèm hạn giữ chỗ (`holdExpiresAt`), trạng thái và số tiền thanh toán gần nhất, cùng trạng thái và số tiền hoàn tiền liên quan.
3. **Given** khách hàng chưa có đơn đặt phòng nào hoặc không có đơn khớp từ khóa/bộ lọc, **When** truy vấn lịch sử đặt phòng, **Then** hệ thống trả về danh sách rỗng hợp lệ cùng bộ đếm tổng hợp nhất quán.

---

### Edge Cases

- Khách hàng gửi giá trị `totalAmount` bị chỉnh sửa từ phía client khi tạo đơn: hệ thống phải tự tính lại đơn giá × thời lượng × số phòng từ cấu hình địa điểm và bỏ qua giá trị client.
- Khách hàng mở trang thanh toán lại sau 10 phút 01 giây khi cron thu hồi chưa kịp chạy: `createCheckout` phải kiểm tra hạn giữ chỗ và từ chối trước khi tạo liên kết thanh toán.
- Webhook thanh toán trùng lặp được gửi đồng thời từ cổng thanh toán: nhiều request cùng `eventKey` đua vào giao dịch phải kết thúc an toàn với phản hồi thành công idempotent, không trả lỗi `400` cho cổng thanh toán.
- Thu hồi phòng cho đơn theo giờ (`HOURLY`) khi hủy hoặc hết hạn giữ chỗ: không được ném lỗi khi không có dòng availability theo ngày cần hoàn trả, vì đơn theo giờ tính công suất qua `startTime`/`endTime`.
- Đơn đặt phòng theo giờ có giờ nhận phòng cách hiện tại 25 giờ nhưng ngày hiện tại đã sát ngày nhận phòng: tính mốc hoàn tiền theo dấu thời gian chính xác `startTime` (thay vì ép `07:00 UTC` theo ngày) để trả đúng `50%` thay vì `0%`.
- Truy vấn lịch sử đặt phòng truyền `status=0` (chuỗi `"0"` trên query string): không được rơi vào kiểm tra falsy khiến bỏ qua bộ lọc `CREATED`.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001 (UC-04.1 - Tạo đơn & Validation)**: Hệ thống MUST xác thực địa điểm tồn tại, đang hoạt động và không bị khóa, từ chối tự đặt địa điểm của chính mình (`ownerId === userId` trả `403 Forbidden`), kiểm tra chế độ thuê (`HOURLY`/`NIGHTLY`), từ chối mốc thời gian quá khứ và thời lượng dưới `minHours`, lưu ghi chú tùy chọn (`note`), và tự tính `totalAmount` hoàn toàn ở phía máy chủ từ giá niêm yết của địa điểm.
- **FR-002 (UC-04.1 - Hold-Slot 2 tầng & 10 phút)**: Hệ thống MUST thiết lập thời hạn giữ chỗ tạm thời đúng `10` phút (`holdExpiresAt = createdAt + 10 phút`) cho mỗi đơn mới tạo, áp dụng cơ chế kiểm soát giữ chỗ hai tầng — tầng kiểm tra nhanh trạng thái giữ chỗ tạm thời (bộ nhớ đệm TTL 600s trong tiến trình cho tầng kiểm tra nhanh, không thêm dependency Redis mới) kết hợp khóa bi quan mức dòng trong giao dịch cơ sở dữ liệu — để bảo đảm không vượt quá số phòng khả dụng, và phát thông báo `BOOKING_CREATED` sau khi commit.
- **FR-003 (UC-04.1 - Thu hồi đơn hết hạn giữ chỗ)**: Hệ thống MUST tách tiến trình thu hồi định kỳ sang một bộ lập lịch riêng (`BookingExpirationScheduler`), sử dụng khóa bỏ qua dòng đang bị khóa (`FOR UPDATE SKIP LOCKED` hoặc cơ chế tương đương) để xử lý từng đơn quá hạn giữ chỗ `10` phút trong giao dịch độc lập, chuyển đơn sang `CANCELLED`, giao dịch `UNPAID` sang `EXPIRED`, hoàn trả phòng trống an toàn (hỗ trợ cả `NIGHTLY` lẫn `HOURLY` không lỗi khi dòng ngày chưa tồn tại) và phát thông báo `HOLD_EXPIRED` tới Khách hàng và Chủ cơ sở.
- **FR-004 (UC-04.2 - Khởi tạo thanh toán cọc VietQR)**: Hệ thống MUST xác minh quyền sở hữu đơn, trạng thái chờ thanh toán (`CREATED`/`PENDING_PAYMENT`), và thời hạn giữ chỗ 10 phút (`holdExpiresAt > now`) trước khi khởi tạo giao dịch cọc 15% và gọi cổng thanh toán ngoài bên ngoài phạm vi transaction cơ sở dữ liệu; phản hồi checkout MUST bao gồm thông tin mã QR, mã định danh thanh toán (`paymentId`) và mốc hết hạn giữ chỗ (`holdExpiresAt`).
- **FR-005 (UC-04.2 - Webhook an toàn, Idempotent & SSE)**: Hệ thống MUST xác thực chữ ký số webhook, xử lý khóa trùng lặp đồng thời an toàn bằng cách bắt xung đột khóa duy nhất và trả về kết quả đã xử lý (không trả `400` khi gửi lặp đồng thời), ghi nhận webhook thành công đến muộn sau khi đơn đã đóng để đối soát mà không ghi đè trạng thái đã đóng, phát sự kiện `payment.succeeded` qua event bus sau commit để gửi email/push/SSE thay vì gắn chặt logic gửi mail trong service thanh toán, và phát hành mã vé điện tử QR (`qrTicketToken`) và endpoint vé được tách sang UC-05 (`BE-03`), trong UC-04 chỉ xác nhận đơn `CONFIRMED`, giao dịch `PAID` và phát thông báo. Luồng SSE trạng thái thanh toán MUST bảo đảm xác thực token hợp lệ, kiểm tra thu hồi và quyền sở hữu giao dịch mà không ghi log token thô.
- **FR-006 (UC-04.3 - Hủy đặt phòng)**: Hệ thống MUST cho phép khách hàng hủy đơn thuộc sở hữu của mình ở các trạng thái hợp lệ (`CREATED`, `PENDING_PAYMENT`, `CONFIRMED`), từ chối hủy nếu đơn đã `CANCELLED`, `COMPLETED` (hoặc đã nhận phòng), đóng liên kết thanh toán ngoài nếu đơn chưa thanh toán, hoàn trả phòng trống và phát thông báo `BOOKING_CANCELLED` tới Khách hàng và Chủ cơ sở.
- **FR-007 (UC-04.4 - Chính sách hoàn tiền trên tiền cọc 15%)**: Khi hủy đơn đã thanh toán, hệ thống MUST tính khoảng thời gian còn lại tới mốc nhận phòng thực tế (`startTime` cho thuê theo giờ; `14:00` giờ Việt Nam GMT+7 của `startDate` cho thuê theo đêm), áp dụng bậc hoàn `100%` (`>= 72h`), `50%` (`>= 24h` và `< 72h`), `0%` (`< 24h`) trên **số tiền cọc đã thanh toán (`payment.amount`)**, bắt buộc thông tin ngân hàng và tạo `TBRefundRequest` (`PENDING`) + đặt payment sang `REFUND_PENDING` + thông báo Admin chỉ khi `refundPercentage > 0`; khi `refundPercentage === 0` (`< 24h`), không bắt buộc thông tin ngân hàng, không tạo `TBRefundRequest`, giữ nguyên trạng thái thanh toán `PAID` (tiền cọc đã quyết toán không hoàn), chuyển trạng thái đơn sang `CANCELLED` và không tạo bản ghi hoàn tiền (`refundRequestId = null`).
- **FR-008 (UC-04.5 - Lịch sử đặt phòng)**: Hệ thống MUST hỗ trợ lọc chính xác mọi `BookingStatus` kể cả giá trị `0` (`CREATED`) và `1` (`PENDING_PAYMENT`), trả về `summary` đếm đầy đủ toàn bộ các đơn của người dùng, và kèm thông tin `holdExpiresAt`, trạng thái/số tiền thanh toán gần nhất và trạng thái/số tiền hoàn tiền (nếu có) trên từng đơn đặt phòng.

### Key Entities *(include if feature involves data)*

- **Booking (`TBBooking`)**: Đơn đặt phòng gắn với khách hàng, địa điểm, hình thức thuê (`HOURLY`/`NIGHTLY`), khoảng ngày/giờ, số lượng phòng, ghi chú, tổng chi phí do máy chủ tính, trạng thái đơn và mốc hết hạn giữ chỗ (`holdExpiresAt`).
- **Payment (`TBPayment`)**: Giao dịch thanh toán cọc 15% cho một đơn đặt phòng, lưu số tiền cọc, mã đơn cổng thanh toán, mã QR, trạng thái thanh toán và thời điểm thanh toán thành công (`paidAt`).
- **Webhook Event (`TBPayosWebhookEvent`)**: Bằng chứng sự kiện webhook từ cổng thanh toán với khóa duy nhất chống xử lý trùng lặp đồng thời và ghi chú đối soát cho giao dịch đến muộn.
- **Refund Request (`TBRefundRequest`)**: Hồ sơ yêu cầu hoàn tiền phát sinh khi hủy đơn đã thanh toán có tỷ lệ hoàn dương (`> 0%`), lưu phần trăm hoàn, số tiền hoàn, phí hủy trên tiền cọc và thông tin ngân hàng thụ hưởng.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100% đơn đặt phòng mới tạo áp dụng đơn giá từ máy chủ và thiết lập thời hạn giữ chỗ 10 phút; mọi yêu cầu thanh toán sau mốc 10 phút đều bị từ chối với xác suất vượt qua kiểm tra bằng 0%.
- **SC-002**: Dưới tải đặt phòng đồng thời vượt quá số lượng phòng trống, 0% trường hợp xảy ra đặt vượt quá số phòng niêm yết (`0` overbooking).
- **SC-003**: Khi nhận đồng thời nhiều webhook trùng lặp cho cùng một giao dịch thanh toán, 100% request hợp lệ trả về trạng thái xử lý thành công idempotent (0% trả về lỗi 400 do tranh chấp ghi trùng khóa) và trạng thái đơn chỉ chuyển đổi đúng 1 lần.
- **SC-004**: 100% yêu cầu hủy đơn đã thanh toán tính đúng mức hoàn tiền (`100%`/`50%`/`0%`) trên số tiền cọc đã thanh toán theo mốc thời gian nhận phòng thực tế; 0 hồ sơ hoàn tiền `0%` được tạo ra trong cơ sở dữ liệu.
- **SC-005**: Lịch sử đặt phòng trả về đầy đủ và chính xác bộ lọc cũng như bộ đếm cho 100% trạng thái đơn (bao gồm trạng thái `0` và `1`) kèm trạng thái thanh toán và hoàn tiền liên quan.

## Assumptions

- Múi giờ nghiệp vụ mặc định cho hình thức thuê theo đêm tại Việt Nam là GMT+7 (`Asia/Ho_Chi_Minh`), với giờ nhận phòng chuẩn `14:00` và giờ trả phòng chuẩn `12:00`.
- Hình thức thuê theo gói (`PKG` / `tb_location_pricing`) thuộc phạm vi nâng cấp biểu giá ở UC-07 (`BE-11`), chưa áp dụng trong UC-04 (`HOURLY` và `NIGHTLY` là hai hình thức hiện hành).
- Dịch vụ gửi email xác nhận, ghi nhận thông báo và push notification FCM nền tảng từ UC-02 đã sẵn sàng để kích hoạt qua domain event sau khi giao dịch DB commit.

## Decision log

| ID | Type | Content | Decision / Assumption | Status | Source | Impact |
|---|---|---|---|---|---|---|
| Q-01 | GAP | Phát hành `qrTicketToken` khi thanh toán thành công tại `UC-04.2` hay để sang `UC-05` (`BE-03`)? | Defer `qrTicketToken` generation & column to `UC-05` (Option A) | RESOLVED | `docs/usecase-audit.md`, `BE-03` | FR-005, US-2 |
| Q-02 | GAP | Cơ chế lưu trữ cho Tier-1 Hold-Slot Cache (`TTL = 600s`, `BE-07`): bộ nhớ đệm trong tiến trình hay bổ sung Redis? | In-process TTL cache (600s) + Tier-2 MySQL pessimistic lock (Option A) | RESOLVED | `docs/gap-analysis.md`, `BE-07` | FR-002, US-1 |
| Q-03 | CONFLICT | Trạng thái `TBPayment` khi hủy đơn đã thanh toán sát giờ (`< 24h`, hoàn `0%`, không tạo hồ sơ hoàn tiền): giữ `PAID` hay chuyển `CANCELLED`? | Keep `PaymentStatus.PAID` on `0%` refund cancellation (Option A) | RESOLVED | `docs/usecase-audit.md`, `BE-08` | FR-007, US-3 |
