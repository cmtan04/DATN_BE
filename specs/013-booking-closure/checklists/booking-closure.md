# Booking Closure Checklist: Đóng đơn đúng cách

**Purpose**: Kiểm tra chất lượng yêu cầu về tiền, chống lợi dụng và chuyển trạng thái trước khi viết code
**Created**: 2026-12-22
**Feature**: [spec.md](../spec.md)

**Review Ownership**: Người duyệt đánh dấu `[x]` khi yêu cầu đã đủ rõ. Dấu này không có nghĩa là code đã xong.

## Requirement Completeness

- [ ] CHK001 Mọi lối ra của bước chờ phản hồi và tranh chấp đã được nêu chưa? [Completeness, Spec §US-3]
- [ ] CHK002 Người nhận và kênh thông báo có được nêu cho từng lần đóng đơn không? [Completeness, Spec §FR-006, §FR-019]
- [ ] CHK003 Dữ liệu phải lưu để truy vết người báo, người hủy và người kết luận có đủ không? [Completeness, Spec §FR-007, §FR-017, §FR-019]

## Requirement Clarity

- [ ] CHK004 "Giờ trả phòng" có được xác định cho cả đặt theo giờ và theo đêm không? [Clarity, Spec §Edge Cases]
- [ ] CHK005 Hai khoảng 24 giờ (hạn báo và hạn phản hồi) có mốc bắt đầu riêng, rõ ràng không? [Clarity, Spec §FR-017, §FR-018]
- [ ] CHK006 Có rõ đơn nào được chia cọc và đơn nào không? [Clarity, Spec §FR-009, §FR-010]

## Requirement Consistency

- [ ] CHK007 Công thức chia có nhất quán với phí hủy muộn không? [Consistency, Spec §FR-010]
- [ ] CHK008 Quyền hủy của Quản trị viên có nhất quán giữa US-1, US-2 và US-3 không? [Consistency, Spec §FR-002]
- [ ] CHK009 Quy tắc không nhập hộ tài khoản có nhất quán với đặc tả 012 không? [Consistency, Spec §FR-004]

## Acceptance Criteria Quality

- [ ] CHK010 Tổng tiền sau khi đóng đơn có đo được bằng một phép so không? [Measurability, Spec §SC-003]
- [ ] CHK011 Yêu cầu chống lợi dụng có tiêu chí đo được không? [Measurability, Spec §SC-006]

## Edge Case Coverage

- [ ] CHK012 Trường hợp cơ sở từ chối đón khách có lối xử lý không? [Coverage, Spec §US-3]
- [ ] CHK013 Đơn cũ trước khi phát hành và máy chủ dừng dài ngày có được nêu không? [Coverage, Spec §Edge Cases]
- [ ] CHK014 Thao tác đồng thời giữa các vai trò có được nêu không? [Coverage, Spec §FR-014]

## Dependencies & Assumptions

- [ ] CHK015 Rủi ro khách bỏ lỡ thông báo có được người dùng chấp nhận không? [Assumption, Spec §A-11]
- [ ] CHK016 Hạn 24 giờ để Chủ cơ sở báo có được người dùng chấp nhận không? [Assumption, Spec §A-07]
- [ ] CHK017 Thứ tự phát hành giữa web khách, ứng dụng và CMS có được nêu không? [Dependency, Spec §Assumptions]

## Notes

- `/speckit-implement` chỉ đọc trạng thái danh sách này, không tự đánh dấu.
