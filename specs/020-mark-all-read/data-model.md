# Data Model: 020-mark-all-read

Không thêm bảng, cột, chỉ mục hay migration. Dùng `tb_notification` như ở [019](../019-notification-audience/data-model.md).

| Bước | Điều kiện | Thay đổi |
|---|---|---|
| Đánh dấu tất cả | `userId = <phiên> AND isRead = 0 AND deletedAt IS NULL AND (audience = <aud của phiên> OR audience IS NULL)` | `isRead = 1`; `updatedAt` tự đổi, như khi đọc từng cái |

Trạng thái chỉ đi một chiều: chưa đọc → đã đọc.
