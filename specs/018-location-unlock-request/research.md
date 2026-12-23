# Research: 018-location-unlock-request

Dựa trên code ở `origin/develop` (`e41847c`).

## R1. Chi tiết cho chủ cơ sở và Quản trị viên

- **Decision**: Tách phần dựng dữ liệu của `LocationRepository.getLocationDetail` thành hàm riêng nhận một `TBLocation`. Hàm công khai giữ nguyên điều kiện ẩn, khóa, chủ cơ sở ngừng hoạt động. Thêm `getManagedLocationDetail(id)` không có điều kiện đó, trả thêm `lockReason`, `lockedAt`, `unlockRequest`.
- **Đủ để sửa rồi lưu**: chi tiết công khai thiếu dữ liệu mà `PATCH` cần, nên chi tiết quản lý trả thêm `services[].serviceId`, cả dịch vụ có liên kết đang tắt (`isActive: false`, vì `PATCH` xóa mọi liên kết không được gửi lại), và `address.province`, `district`, `country`. `media[].type` trả chữ thường, vì dữ liệu cũ viết `IMAGE`, `VIDEO` mà `PATCH` chỉ nhận chữ thường. Dịch vụ bị Quản trị viên ngừng toàn hệ thống vẫn không trả, vì `PATCH` tự giữ chúng.
- **Rationale**: Cùng một nguồn dữ liệu, không lặp truy vấn. Trường riêng tư chỉ có ở hàm quản lý nên API công khai không thể lộ.
- **Alternatives**: Nới điều kiện của API công khai theo người gọi: dễ lộ địa điểm bị khóa, bác bỏ.

## R2. Sửa địa điểm bị khóa

- **Decision**: Không đổi `updateOwnerLocation`: nó đã cho sửa mọi trường và chỉ chặn `isActive: true`. Chỉ thêm ca kiểm thử giữ hành vi này.

## R3. Lưu lý do khóa

- **Decision**: Thêm `lockReason varchar(500) NULL`, `lockedAt timestamp(6) NULL` vào `tb_location`. Khóa mới ghi cả hai; mở khóa xóa cả hai; khóa lại chỉ điền `lockReason` nếu đang trống.
- **Rationale**: Hiện lý do chỉ nằm trong nội dung thông báo. `lockedAt` còn dùng để biết yêu cầu thuộc lần khóa nào (R5).

## R4. Bảng yêu cầu

- **Decision**: Bảng mới `tb_location_unlock_request`.
- **Alternatives**: Ghi thẳng vào `tb_location`: mất lịch sử và người xử lý. Dùng lại bảng câu hỏi: bảng đó công khai cho khách. Đều bác bỏ.
- **Hệ quả**: Hiến pháp mục IV từ 25 lên 26 bảng (C-01), chỉ sửa sau khi được duyệt.

## R5. Yêu cầu của lần khóa hiện tại

- **Decision**: Chỉ trả khi `isLocked`; lấy yêu cầu mới nhất có `createdAt >= lockedAt`; nếu `lockedAt` trống thì không lọc theo thời gian. `lockedAt` và `createdAt` của yêu cầu đều do ứng dụng ghi bằng `new Date()`, gọi sau khi đã khóa được dòng địa điểm, để dùng chung một đồng hồ và đúng thứ tự.
- **Nơi đọc**: `LocationRepository` đọc bảng yêu cầu qua `dataSource` sẵn có của nó, nên `LocationModule` không phải import module mới (tránh vòng lặp).

## R6. Đồng thời

- **Decision**: Gửi, khóa/mở khóa và từ chối đều khóa dòng `tb_location` (`pessimistic_write`) trước khi đụng bảng yêu cầu, trong giao dịch `READ COMMITTED`. Từ chối đọc `locationId` của yêu cầu, khóa địa điểm, rồi `UPDATE ... WHERE id AND status = 'PENDING'`; 0 dòng nghĩa là đã xử lý.
- **Rationale**: Hai lượt gửi phải xếp hàng nên chỉ một lượt qua được phép kiểm tra. Mở khóa cập nhật yêu cầu đang chờ trong cùng giao dịch. Thứ tự khóa luôn là địa điểm rồi yêu cầu. Nếu từ chối không khóa địa điểm, nó khóa dòng chính rồi chỉ mục `status`, còn mở khóa đi ngược lại, có thể khóa chéo.
- **Module**: `LocationUnlockModule` import `LocationModule` và `NotificationDataModule`, export repository; `AdminModule` import nó để mở khóa chấp nhận được yêu cầu.
- **Alternatives**: Chỉ mục duy nhất có điều kiện: MySQL không có; cột sinh thêm phức tạp mà không cần.

## R7. Chấp nhận yêu cầu

- **Decision**: Không có API chấp nhận riêng. `PATCH /admin/locations/:id/status` với `isLocked: false` chuyển yêu cầu đang chờ thành `APPROVED`.
- **Rationale**: Chỉ một đường mở khóa nên không thể có địa điểm đã mở mà yêu cầu vẫn chờ.
- **Kèm theo**: Trạng thái không đổi thì không gửi thông báo (FR-014); hiện mở khóa hai lần gửi hai thông báo. Nội dung thông báo mở khóa nhắc bật hoạt động lại.

## R8. Thông báo

- **Decision**: Thêm `LOCATION_UNLOCK_REQUESTED` (Quản trị viên) và `LOCATION_UNLOCK_REJECTED` (chủ cơ sở, có đẩy). Cột `type` là chuỗi nên không cần migration. `NotificationPushService` chỉ đẩy các loại trong `pushTypes`, nên phải thêm `LOCATION_UNLOCK_REJECTED` vào đó. `locationId` để trống vì trường đó dẫn tới trang công khai, nơi địa điểm bị khóa trả 404. Dùng `NotificationWriter.activeAdminIds` và `stage` sẵn có.

## R9. Quy tắc bộ tệp

- **Decision**: Một decorator dùng chung cho `media` ở DTO tạo và sửa: ít nhất 1 `image`, tối đa 1 `video`. `ArrayMaxSize(8)` giữ nguyên.
- **Ảnh bìa**: Hai nơi thật sự chọn ảnh bìa (`LocationRepository.getThumbnails` và truy vấn đơn trong `booking.repository.ts`) thêm điều kiện khác `video` ngay trong câu SQL. Truy vấn địa điểm liên quan có một phép nối ảnh không dùng tới (ảnh lấy từ `getThumbnails`): bỏ phép nối đó. Dữ liệu cũ viết `VIDEO` vẫn khớp vì collation không phân biệt hoa thường; ca kiểm thử dùng chữ hoa để chắc chắn.

## R10. Tải video

- `POST /upload/signature` và `POST /upload/video` đã nhận MP4, WebM, MOV tới 50 MB. Không sửa.
