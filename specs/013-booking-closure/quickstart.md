# Quickstart: Kiểm chứng đóng đơn

## Kịch bản

1. Quản trị viên hủy đơn đã trả cọc còn 10 giờ tới giờ nhận phòng: hoàn 100%, không có khoản chi, khách khai tài khoản, yêu cầu về chờ duyệt.
2. Quản trị viên hủy đơn chưa trả, đơn đã nhận phòng, đơn đã chốt, thiếu lý do.
3. 20 lượt đồng thời gồm Quản trị viên hủy, khách hủy và Chủ cơ sở nhận phòng: một lượt có hiệu lực, tối đa một yêu cầu hoàn.
4. Khóa địa điểm: xem trước số đơn, giữ đơn, hủy hết; đơn đang lưu trú không đổi.
5. Chủ cơ sở báo không đến, khách im lặng 24 giờ: chốt, một khoản chi bằng nửa cọc, không nằm trong duyệt toàn bộ.
6. Chủ cơ sở báo, khách phản hồi, Quản trị viên lần lượt kết luận đã ở, không đến, và hủy hoàn 100%.
7. Không ai báo: tự đóng, không có khoản chi; khách vẫn phản hồi được và đánh giá được sau khi kết luận đã ở.
8. Đơn đã nhận phòng quá 24 giờ: tự hoàn tất, doanh thu tính vào ngày trả phòng đã đặt, đánh giá được.
9. Chạy bộ lịch hai lượt cùng lúc trên cùng dữ liệu: mỗi đơn một lần đóng.
10. Khách hủy sau giờ trả phòng: bị từ chối, không có khoản chi.

## Lệnh

```powershell
npx jest
```

```powershell
npm run build
```

```powershell
npm run lint
```

Live E2E chạy trên MySQL local với schema tạm, tài khoản `e2e-*`, xóa schema sau khi chạy.

## Phát hành

1. Rebase lên `origin/develop`, chạy lại kiểm tra, rồi mở PR vào `develop`.
2. Sao lưu cơ sở dữ liệu, dừng máy chủ, chạy migration, khởi động bản mới. Người dùng tự thực hiện trên cơ sở dữ liệu thật.
3. Phút đầu tiên, mọi đơn cũ quá hạn sẽ được đóng và khách nhận thông báo. Kiểm tra số lượng trước khi chạy.
4. Phát hành nút "tôi đã đến" trên web khách và ứng dụng trước nút báo khách không đến trên CMS.
