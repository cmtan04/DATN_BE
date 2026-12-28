# API Requirements Checklist: Bổ sung backend cho giao diện hiện tại

**Purpose**: Kiểm tra chất lượng yêu cầu về hợp đồng API, quyền và tương thích trước khi viết code
**Created**: 2026-12-23
**Feature**: [spec.md](../spec.md)

**Review Ownership**: Người duyệt đánh dấu `[x]` khi yêu cầu đã đủ rõ. Dấu này không có nghĩa là code đã xong.

## Requirement Completeness

- [ ] CHK001 Quyền cho từng thao tác ghi trên tiện ích có được nêu không? [Completeness, Spec §FR-001]
- [ ] CHK002 Ảnh hưởng của việc tắt có được nêu riêng cho tiện ích và loại hình không? [Completeness, Spec §FR-008]
- [ ] CHK003 Các trường tìm kiếm khoản hoàn có được liệt kê đủ không? [Completeness, Spec §FR-009]

## Requirement Clarity

- [ ] CHK004 "Trùng tên" có được định nghĩa về hoa thường và khoảng trắng không? [Clarity, Spec §FR-002]
- [ ] CHK005 Ba trạng thái địa điểm có loại trừ nhau và có thứ tự ưu tiên không? [Clarity, Spec §FR-012]
- [ ] CHK006 "Giờ nhận phòng" của khoản hoàn có gắn với mốc tính mức hoàn không? [Clarity, Spec §FR-011]

## Requirement Consistency

- [ ] CHK007 Yêu cầu trả cả mục đã tắt có mâu thuẫn với yêu cầu ẩn tiện ích đã tắt không? [Consistency, Spec §FR-005, §FR-008]
- [ ] CHK008 Cách đếm đánh giá có thống nhất với danh sách khách xem được không? [Consistency, Spec §FR-016, §SC-004]

## Scenario & Edge Case Coverage

- [ ] CHK009 Có yêu cầu cho việc sửa địa điểm khi tiện ích của nó đang tắt không? [Coverage, Spec §FR-006, §FR-008]
- [ ] CHK010 Xung đột giữa xóa và gắn tiện ích cùng lúc có được nêu không? [Edge Case, Spec §Edge Cases]
- [ ] CHK011 Dữ liệu có từ trước có trạng thái mặc định rõ ràng không? [Edge Case, Spec §FR-004]

## Dependencies & Assumptions

- [ ] CHK012 Thay đổi phá vỡ tương thích có được liệt kê không? [Dependency, Spec §FR-017, §A-03]
- [ ] CHK013 Phần việc của từng client có được tách khỏi phạm vi không? [Assumption, Spec §Assumptions]
