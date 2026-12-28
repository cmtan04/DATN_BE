# Data Model: Hoàn cọc và chi trả tự động

## Bảng mới `tb_bank_transfer`

Kế thừa `BaseEntity`. Mỗi dòng là một lần duyệt chuyển tự động.

| Cột | Kiểu | Ràng buộc | Ý nghĩa |
|---|---|---|---|
| `kind` | varchar(20) | NOT NULL | `REFUND` hoặc `OWNER_PAYOUT` |
| `sourceId` | int | NOT NULL | Id của `tb_refund_request` hoặc `tb_owner_payout` |
| `attempt` | int | NOT NULL, ≥ 1 | Lần thứ mấy của nguồn đó |
| `lockKey` | varchar(40) | NULL, UNIQUE | `<kind>:<sourceId>`; chỉ `NULL` khi `FAILED` |
| `referenceId` | varchar(40) | NOT NULL, UNIQUE | `RF-<id>-<attempt>-<8 ký tự ngẫu nhiên>` hoặc `OP-…` |
| `idempotencyKey` | varchar(36) | NOT NULL | UUID, dùng lại cho mọi lần gửi của dòng này |
| `amount` | int | NOT NULL, > 0 | Bản chốt |
| `bankBin` | varchar(6) | NOT NULL | Bản chốt |
| `accountNumber` | varchar(19) | NOT NULL | Bản chốt |
| `accountHolder` | varchar(100) | NOT NULL | Bản chốt |
| `status` | varchar(20) | NOT NULL, mặc định `QUEUED` | Xem bên dưới |
| `sendCount` | int | NOT NULL, mặc định 0, ≤ 5 | Số lần gọi tạo lệnh |
| `sentAt` | datetime | NULL | Lần gọi tạo lệnh gần nhất |
| `channel` | varchar(12) | NULL | Dấu nhận biết kênh chi đã gửi, không phải bí mật (R17) |
| `gatewayId` | varchar(100) | NULL, UNIQUE | Id lệnh chi của payOS |
| `bankReference` | varchar(100) | NULL | Mã tham chiếu ngân hàng |
| `recipientName` | varchar(100) | NULL | Tên người nhận payOS trả về |
| `errorMessage` | varchar(500) | NULL | Lý do lỗi, đã bỏ số tài khoản |
| `approvedBy` | int | NOT NULL | Quản trị viên duyệt |
| `lastCheckedAt` | datetime | NULL | Lần tra gần nhất |
| `alertedAt` | datetime | NULL | Đã cảnh báo treo hoặc lệch; điều kiện để được kết luận tay |
| `resolvedBy` | int | NULL | Quản trị viên kết luận tay |
| `resolveNote` | varchar(500) | NULL | Ghi chú khi kết luận tay |
| `completedAt` | datetime | NULL | Lúc có kết quả cuối |

Chỉ mục: `UQ_BANK_TRANSFER_LOCK(lockKey)`, `UQ_BANK_TRANSFER_REFERENCE(referenceId)`, `UQ_BANK_TRANSFER_GATEWAY(gatewayId)`, `IDX_BANK_TRANSFER_SOURCE(kind, sourceId)`, `IDX_BANK_TRANSFER_STATUS(status, lastCheckedAt)`.

### Trạng thái lệnh chi
```text
QUEUED ──► SENDING ──► SENT ──► SUCCEEDED
              │          └────► FAILED
              └───────────────► FAILED
```
`SUCCEEDED` và `FAILED` là cuối. `SENDING` nghĩa là **có thể** payOS đã nhận. `SENDING` và `SENT` có `alertedAt` được Quản trị viên kết luận thành `SUCCEEDED` hoặc `FAILED` theo R16. `QUEUED` chưa gửi được hủy thành `FAILED`.

## `tb_refund_request`

| Cột thêm | Kiểu | Ý nghĩa |
|---|---|---|
| `bankBin` | varchar(6) NULL | Mã ngân hàng nhận |
| `transferReference` | varchar(100) NULL | Mã giao dịch: `gatewayId` khi tự động, do Quản trị viên nhập khi chuyển tay |
| `manualBy` | int NULL | Quản trị viên đang giữ để chuyển tay |
| `needsReview` | tinyint(1) NOT NULL, mặc định 0 | Bật khi một lệnh chi thất bại hoặc khi yêu cầu khách sửa tài khoản; còn bật thì không được về `PENDING` |

`RefundStatus` thêm `PROCESSING`, `MANUAL`, `FAILED`, `NEEDS_BANK_INFO`.

| Từ | Sang | Khi |
|---|---|---|
| `PENDING`, `FAILED` | `PROCESSING` | Duyệt tự động |
| `PROCESSING` | `COMPLETED` | Lệnh chi thành công |
| `PROCESSING` | `FAILED` | Lệnh chi thất bại |
| `PENDING`, `FAILED`, `NEEDS_BANK_INFO` | `MANUAL` | Nhận chuyển tay; ghi `manualBy` |
| `MANUAL` | `COMPLETED` | Người đang giữ ghi mã giao dịch |
| `MANUAL` | `PENDING` hoặc `FAILED` | Người đang giữ xác nhận chưa chuyển; về `FAILED` khi `needsReview = 1`. Người giữ bị khóa tài khoản thì Quản trị viên khác được làm thay, như `PayoutService.mayHandle` |
| `PENDING`, `FAILED`, `NEEDS_BANK_INFO` | `REJECTED` | Từ chối |
| `PENDING`, `FAILED` | `NEEDS_BANK_INFO` | Yêu cầu khách cập nhật; lý do lưu ở `adminNote` |
| `NEEDS_BANK_INFO` | `PENDING` | Khách gửi tài khoản mới; `adminNote` về `NULL`, `needsReview` về 0 |
| `NEEDS_BANK_INFO` | `FAILED` | Quản trị viên rút lại yêu cầu cập nhật; `adminNote` về `NULL` |

`processedBy`, `processedAt` ghi lúc hoàn tất hoặc từ chối; khi tự động, `processedBy` là người duyệt. `tb_payment.status` chỉ đổi khi hoàn tất hoặc từ chối, như hiện nay.

## `tb_owner_payout`

Không thêm cột. `PayoutStatus` thêm `FAILED`.

| Từ | Sang | Khi |
|---|---|---|
| `PENDING`, `FAILED` | `PROCESSING` | Duyệt tự động hoặc bắt đầu chuyển tay; chốt tài khoản, tăng `claimVersion`, ghi lịch sử `CLAIM` |
| `PROCESSING` | `PAID` | Lệnh chi thành công, `transferReference = gatewayId`, lịch sử `CONFIRM`; hoặc xác nhận chuyển tay |
| `PROCESSING` | `FAILED` | Lệnh chi thất bại, lịch sử `RELEASE` kèm lý do, xóa bản chốt |
| `PROCESSING` | `PENDING` hoặc `FAILED` | Trả về hàng chờ, chỉ khi chuyển tay; về `FAILED` nếu khoản từng có lệnh chi thất bại, để không lọt vào duyệt toàn bộ |

## Enum thông báo

Thêm `TRANSFER_ALERT` (chỉ cho Quản trị viên: lệnh lỗi, treo, lệch) và `REFUND_BANK_INFO_REQUIRED` (cho khách, có đẩy). Khóa sự kiện phải khác nhau mỗi vòng vì trùng khóa bị bỏ qua: cảnh báo dùng `transfer:<id>:<stuck|mismatch|failed|name>`, yêu cầu cập nhật và khách đã cập nhật có kèm thời điểm. Dùng lại `REFUND_DECIDED`, `REFUND_REQUESTED`, `OWNER_PAYOUT`, `BANK_ACCOUNT_CHANGED`.

## Migration

`1798156800000-bank-transfer.ts`: tạo bảng, thêm bốn cột. Không sửa hay xóa dữ liệu cũ. `down` từ chối chạy khi còn dòng `QUEUED`, `SENDING`, `SENT`, để không mất dấu tiền đang chuyển; nếu không thì đưa `NEEDS_BANK_INFO`, `FAILED` về `PENDING`, khoản chi `FAILED` về `PENDING` (còn `MANUAL` cũng từ chối chạy) rồi xóa cột và bảng.
