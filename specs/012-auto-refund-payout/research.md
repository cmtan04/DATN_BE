# Research: Hoàn cọc và chi trả tự động

Nguồn: tài liệu payOS đọc ngày 2026-12-22, mã nguồn `@payos/node` 2.0.5 đã cài, và code hiện tại của `be-datn`.

## Dữ kiện về kênh chi payOS

| Dữ kiện | Nguồn | Mức chắc chắn |
|---|---|---|
| `POST /v1/payouts` bắt buộc `x-idempotency-key`, `x-signature`; body `referenceId, amount, description, toBin, toAccountNumber` | https://payos.vn/docs/api/ | Chắc |
| `GET /v1/payouts?referenceId=` lọc theo mã tham chiếu của ta | Tài liệu API và `GetPayoutListParam` trong SDK | Chắc về hợp đồng, **chưa thử thật** |
| Trạng thái giao dịch: `RECEIVED, PROCESSING, CANCELLED, SUCCEEDED, ON_HOLD, REVERSED, FAILED` | Kiểu dữ liệu trong SDK | Chắc |
| Không thấy webhook cho lệnh chi | Tài liệu API | Chỉ là không tìm thấy |
| Trùng khóa idempotency trả lỗi "đã tồn tại", không phải trả lại kết quả cũ | Danh sách lỗi trong tài liệu | Suy ra |
| Không có môi trường thử | https://payos.vn/docs/moi-truong-test | Chắc |
| Kênh chi có mục khai báo IP máy chủ; không nói có bắt buộc không | Hướng dẫn tạo kênh chuyển tiền | Chưa rõ |
| Phí, hạn mức mỗi lần và mỗi ngày | Không tìm thấy | Chưa rõ |

## R1. Cổng chi tách khỏi cổng thu
**Quyết định**: Interface `IPayoutGateway` xuất qua token `PAYOUT_GATEWAY` (`isConfigured`, `create`, `findByReference`, `get`, `getBalance`), triển khai `PayosPayoutService`, đăng ký trong `PayOSModule`. Khóa riêng `PAYOS_PAYOUT_CLIENT_ID`, `PAYOS_PAYOUT_API_KEY`, `PAYOS_PAYOUT_CHECKSUM_KEY`; thiếu khóa thì `isConfigured()` trả `false`, máy chủ vẫn chạy.
**Lý do**: Hiến pháp mục I. Kênh chi là kênh riêng trên payOS.
**Loại bỏ**: Tự dùng khóa kênh thu khi thiếu khóa kênh chi, vì lỗi cấu hình sẽ chỉ lộ ra lúc chuyển tiền.

## R2. Một bảng lệnh chi cho cả hai loại
**Quyết định**: Bảng `tb_bank_transfer`, mỗi dòng là một lần duyệt, gồm loại nguồn, bản chốt số tiền và tài khoản, trạng thái, mã của payOS.
**Lý do**: Cần dấu vết bền vững **trước khi** gọi mạng, và lịch sử từng lần. Đưa vào hai bảng nguồn sẽ lặp cột và không giữ được lịch sử của hoàn cọc.

## R3. Chặn trùng ở tầng cơ sở dữ liệu
**Quyết định**: Cột `lockKey` duy nhất, giá trị `REFUND:<id>` hoặc `OWNER_PAYOUT:<id>`. Giữ giá trị khi đang chạy **và khi đã thành công**; chỉ xóa về `NULL` khi thất bại. Khi duyệt còn khóa dòng nguồn.
**Lý do**: Kể cả khi code có lỗi, cơ sở dữ liệu vẫn từ chối lệnh thứ hai cho khoản đang chuyển hoặc đã chuyển.

## R4. Gửi lệnh và xử lý kết quả không rõ
1. Duyệt chỉ ghi dòng `QUEUED` trong giao dịch. Sau commit mới đánh thức bộ gửi.
2. Bộ gửi đổi `QUEUED` → `SENDING` và commit, rồi mới gọi payOS ngoài giao dịch.
3. Có kết quả: lưu `gatewayId`, chuyển `SENT` và áp trạng thái.
4. Có bất kỳ lỗi nào: **luôn tra** `findByReference` trước.
   - Tìm thấy đúng một lệnh: tiếp tục như bước 3. Nhiều hơn một: giữ nguyên và cảnh báo.
   - Không thấy, và đây là **lần gửi đầu** (`sendCount = 1`), và payOS từ chối rõ ràng: HTTP `400`, `403`, hoặc HTTP `200` có `code` khác `00` kèm mô tả thuộc danh sách cho phép (dưới hạn mức tối thiểu, vượt hạn mức lần, ngày, tháng, không đủ số dư): `FAILED`. Mã lạ được ghi log không kèm số tài khoản và giữ `SENDING`; danh sách mở rộng dần sau khi chạy thật.
   - Mọi trường hợp khác (mất mạng, quá giờ, `401`, `429`, `5xx`, sai chữ ký phản hồi, lỗi ở lần gửi lại, tra không được): giữ `SENDING`.
5. Dòng `SENDING` có `sentAt` cũ hơn 2 phút: tra lại. Tra được mà không thấy thì gửi lại với **cùng** `referenceId` và `idempotencyKey`. Tối đa 5 lần gửi.
6. Hết 5 lần gửi, hoặc quá 24 giờ kể từ `createdAt`: cảnh báo một lần, tiếp tục tra, **không gửi lại nữa** và **không** tự chuyển `FAILED`. Quản trị viên kết luận theo R16.

`sendCount` và `sentAt` được ghi trong cùng commit **trước** mỗi lần gọi, bằng cập nhật có điều kiện trên giá trị cũ, nên hai tiến trình không thể cùng gửi lại. Kết quả chỉ được áp khi dòng chưa kết thúc.

**Lý do**: SDK ném lỗi cả khi HTTP `200` nhưng `code` khác `00` (`lib/client.js:317`), nên phải phân loại theo cả hai. Ở lần gửi lại, lỗi có thể là "khóa đã tồn tại", tức lệnh trước đã được nhận; coi đó là thất bại rồi cho duyệt lại sẽ chuyển tiền hai lần. Một lần tra không thấy không đủ làm bằng chứng vì bộ lọc chưa được thử thật.
**Loại bỏ**: Gửi lại ngay với mã mới; dùng API gửi theo lô, vì một phản hồi mất sẽ làm cả lô không rõ kết quả và khó ghi lỗi từng khoản.

## R5. Theo dõi kết quả
**Quyết định**: `@Cron` mỗi phút tra các dòng `SENT` và xử lý `QUEUED`, `SENDING`. Có cờ chống chạy chồng trong tiến trình. Lấy theo `lastCheckedAt` cũ nhất, tối đa 100 dòng mỗi lượt; gặp `429` thì dừng lượt đó.
**Lý do**: Không tìm thấy webhook. Đáp ứng SC-003.
**Giới hạn**: Backend một instance, như bộ giữ chỗ hiện tại. Nếu chạy nhiều instance, cả gửi mới lẫn gửi lại vẫn an toàn nhờ cập nhật có điều kiện (R4).

## R6. Ánh xạ trạng thái
| payOS | Trong hệ thống |
|---|---|
| Đúng một giao dịch, `SUCCEEDED` | `SUCCEEDED` |
| Đúng một giao dịch, `FAILED`, `CANCELLED` hoặc `REVERSED` | `FAILED` |
| Chưa có giao dịch, lệnh `REJECTED`, `CANCELLED`, `FAILED` | `FAILED` |
| Nhiều hơn một giao dịch | Giữ `SENT`, cảnh báo |
| Còn lại, kể cả `ON_HOLD` và giá trị lạ | Giữ `SENT` |

Kết thúc khi `referenceId` khớp và, nếu có giao dịch, số tiền, mã ngân hàng, số tài khoản đều khớp bản chốt. Lệch thì giữ nguyên và cảnh báo; Quản trị viên kết luận tay.

Tên người nhận (`toAccountName`) được lưu và so với tên đã khai sau khi bỏ dấu, viết hoa, bỏ khoảng trắng. Khác nhau hoặc không có tên vẫn hoàn tất vì tiền đã đi; khác nhau thì cảnh báo.

## R7. Thứ tự khóa
Mọi nơi khóa **dòng nguồn trước, dòng lệnh chi sau**. Duyệt toàn bộ khóa các dòng nguồn theo `id` tăng dần. Khoản của Chủ cơ sở khóa thêm tài khoản ngân hàng sau khoản chi, như `PayoutService.claim` hiện nay. Mức cô lập `READ COMMITTED`.

## R8. Duyệt toàn bộ đúng tập đã xem
**Quyết định**: Xem trước trả `ids` và `fingerprint` (HMAC-SHA256 của id, số tiền, mã ngân hàng, số tài khoản, tên, sắp theo id; khóa là chuỗi ngẫu nhiên sinh khi máy chủ khởi động, nên khởi động lại thì phải xem lại). Mã ngân hàng dùng để tính là giá trị trước khi Quản trị viên chọn. Bản xem trước kèm tên ngân hàng, số tài khoản đã che và tên chủ tài khoản của từng khoản; khi xác nhận, CMS gửi lại đúng hai giá trị. Máy chủ khóa đúng các `ids`, tính lại; lệch bất kỳ thì `409`, không duyệt khoản nào. Duyệt từng khoản cũng dùng `fingerprint` lấy từ dòng danh sách. Mỗi lần tối đa 200 khoản cũ nhất; xem trước trả thêm `remaining`.
**Lý do**: Không cần lưu phiên xem trước. Khoản mới phát sinh không nằm trong `ids`.

## R9. Kiểm tra số dư
**Quyết định**: Duyệt toàn bộ yêu cầu số dư ≥ tổng đợt duyệt + tổng các dòng `QUEUED`, `SENDING`. Gọi payOS trước khi mở giao dịch. Duyệt từng khoản không kiểm tra; thiếu tiền thì payOS trả lỗi và khoản chuyển sang `FAILED`.
**Giới hạn**: Số dư có thể đổi sau khi kiểm tra. Hậu quả chỉ là khoản lỗi, không phải chuyển sai.

## R10. Ngân hàng của khách
**Quyết định**: Chỉ suy ra ngân hàng nhận được chuyển khoản. Thêm `bankBin` vào yêu cầu hoàn tiền và vào API hủy đơn (không bắt buộc). Thiếu thì so tên đã chuẩn hóa (bỏ dấu cách, dấu chấm, chữ hoa) với bảng mã sẵn có. Không khớp thì để trống. Với yêu cầu cũ, phép so chạy lúc xem và duyệt, không cần cập nhật dữ liệu cũ.
Số tài khoản bỏ khoảng trắng rồi kiểm tra theo mẫu `^[0-9A-Za-z]{6,19}$` như của Chủ cơ sở.
**Loại bỏ**: So gần đúng, vì đoán sai ngân hàng là chuyển sai tiền.

## R11. Chuyển tay làm dự phòng
- Hoàn cọc: phải giữ yêu cầu trước (`manual-claim`), rồi `PATCH /admin/refunds/:id` với `COMPLETED` và `transferReference`. **CMS bản hiện tại chưa làm hai việc này nên sẽ bị từ chối**; phải phát hành CMS cùng đợt.
- Trước khi điền khóa kênh chi, Quản trị viên phải ghi nhận hết các khoản đã chuyển tay mà còn ở `PENDING`, nếu không duyệt toàn bộ sẽ trả lần nữa.
- Chủ cơ sở: giữ nguyên `claim`, `confirm`, `release`. Cả ba từ chối `409` khi khoản có `lockKey`.

## R12. Sửa bảng mã ngân hàng
Đối chiếu `src/utils/vietqr-bank.util.ts` với https://api.vietqr.io/v2/banks ngày 2026-12-22, 37 trên 42 mã đúng, 5 mã sai:

| Mã | Code đang ghi | Đúng là |
|---|---|---|
| `970427` | BVBank | VietABank |
| `970454` | VietABank | BVBank (Bản Việt) |
| `970442` | Shinhan Bank (đúng: `970424`) | Hong Leong |
| `970446` | VRB (đúng: `970421`) | Co-opBank |
| `970435` | CIMB (đúng: `422589`) | Không có trong danh sách |

**Quyết định**: Sửa theo danh sách chính thức. Tách tập được chọn để nhận tiền: chỉ mã có `transferSupported = 1` (bỏ DongA/Vikki, PublicBank, Hong Leong, VRB, IBK, UOB). Tên của mã không được chọn vẫn giữ để hiển thị dữ liệu cũ. Ví điện tử (MoMo, ZaloPay, PVcomBank Pay, BaoKim, MVAS) cố ý không đưa vào vì chưa kiểm chứng kênh chi payOS chuyển được tới ví. Không tự sửa dữ liệu cũ vì không biết Chủ cơ sở chọn theo tên hay theo mã. Bước phát hành trong `quickstart.md` đếm các dòng dùng 5 mã này; CMS chưa có màn hình khai báo nên dự kiến bằng 0.

## R13. Mã tham chiếu và nội dung chuyển
- `referenceId` có 8 ký tự ngẫu nhiên lấy từ `idempotencyKey`. Nếu không, hai cơ sở dữ liệu dùng chung kênh payOS sẽ trùng `RF-1-1`, và bước tra có thể nhận nhầm lệnh cũ rồi báo hoàn tất mà không chuyển.
- `description`: `STAYHUB HOAN COC <id>` hoặc `STAYHUB PHI HUY <id>`, chỉ chữ không dấu và số, tối đa 25 ký tự, không có thông tin cá nhân. Giới hạn của payOS chưa rõ, sẽ xác nhận ở lần chuyển thật đầu tiên.

## R14. An toàn của SDK
Chỉ tạo client khi cả ba khóa kênh chi khác rỗng, vì SDK tự lấy khóa kênh thu khi tham số là `undefined`. Đặt `logLevel: 'off'` vì mức `debug` ghi cả số tài khoản, `maxRetries: 0`, thời gian chờ 10 giây. Số dư SDK trả về là chuỗi; không đổi được sang số thì coi như không đọc được.

## R15. Người gọi các hàm sẽ sửa
Đối chiếu trực tiếp bằng tìm kiếm trong `src` và `test`:

| Hàm | Nơi gọi trong `src` |
|---|---|
| `AdminModerationService.updateRefundStatus` | 1 controller |
| `PayoutService.claim`, `confirm`, `release` | 1 controller |
| `BookingService.validateBankDetails` | `BookingProcessService.cancelLocked` |
| `createAndSaveRefundRequest` | `BookingProcessService.cancelLocked` |

Dưới 15 nơi gọi, nhưng thuộc vùng thanh toán nên cần người dùng duyệt ở Gate 2.

## R17. Đổi kênh chi
Kênh mới nhiều khả năng không thấy lệnh của kênh cũ, nên "không tìm thấy" ở kênh mới không nói lên điều gì. Mỗi dòng lưu `channel` là 12 ký tự đầu của SHA-256 mã client kênh chi, ghi trước lần gửi đầu. Khi khác kênh đang cấu hình: không gửi, không gửi lại, không nhận kết luận, không cho lần chuyển mới của cùng nguồn; chỉ cảnh báo. Lối ra là khôi phục khóa cũ. Dòng `QUEUED` chưa gửi thì chưa có `channel` nên đi theo kênh hiện tại.

## R16. Kết luận tay và hủy lệnh chưa gửi
Trước khi nhận kết luận, máy chủ tra payOS ngoài giao dịch, rồi mới khóa dòng và kiểm tra dòng chưa đổi kể từ lúc tra.

| payOS trả về lúc đó | `SENT` | `NOT_SENT` |
|---|---|---|
| Không tra được | Từ chối | Từ chối |
| Còn xử lý hoặc `ON_HOLD` | Từ chối | Từ chối |
| Nhiều lệnh hoặc nhiều giao dịch | Chỉ khi có ít nhất một `SUCCEEDED` | Chỉ khi tất cả đã thất bại |
| `SUCCEEDED` | Nhận | Từ chối |
| Đã thất bại | Từ chối | Nhận |
| Tra được, không có lệnh | Nhận | Nhận, nếu lần gửi cuối cách ít nhất 24 giờ **và** dòng chưa có `gatewayId` |
| Dòng thuộc kênh chi khác kênh đang cấu hình | Từ chối | Từ chối |

Bổ sung sau review độc lập 2026-12-22:
- Lỗi khi ghi kết quả vào cơ sở dữ liệu cũng được cảnh báo sau 24 giờ như lỗi tra cứu.
- Trước lần chuyển mới, tra lại **mọi** lệnh từng gửi đã đóng, không chỉ lệnh đóng tay.
- Lệnh từng gửi lại mà payOS báo thất bại: tra theo `referenceId` xem có lệnh thứ hai không rồi mới đóng.
- Lệnh `QUEUED` quá 24 giờ vì thiếu khóa có cảnh báo riêng và vẫn gửi được khi có khóa lại.
- Ngân hàng do Quản trị viên chọn bị bỏ khi lệnh lỗi, để chọn lại được.

Vì đã cảnh báo thì không gửi lại nữa (R4 bước 6), không thể có lệnh đang bay khi kết luận.

Trước khi tạo lần chuyển mới cho nguồn từng bị kết luận `NOT_SENT`, máy chủ tra lại **mọi** mã cũ của nguồn đó; có lệnh chưa thất bại, hoặc không tra được, thì từ chối duyệt.

Lệnh `QUEUED` có `sendCount = 0` được hủy về `FAILED` dưới khóa dòng, không cần tra vì chưa từng gửi.
