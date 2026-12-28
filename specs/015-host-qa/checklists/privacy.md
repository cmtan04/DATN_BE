# Privacy Requirements Checklist: Hỏi đáp với chủ phòng

**Purpose**: Kiểm tra chất lượng yêu cầu về dữ liệu cá nhân, quyền và chống lách nền tảng trước khi viết code
**Created**: 2026-12-23
**Feature**: [spec.md](../spec.md)

**Review Ownership**: Người duyệt đánh dấu `[x]` khi yêu cầu đã đủ rõ. Dấu này không có nghĩa là code đã xong.

## Requirement Completeness

- [ ] CHK001 Mọi nơi Chủ cơ sở đọc được thông tin khách đã được liệt kê chưa? [Completeness, Spec §FR-013]
- [ ] CHK002 Người được hỏi, trả lời, ẩn có được nêu rõ theo vai trò không? [Completeness, Spec §FR-001, §FR-003, §FR-009]
- [ ] CHK003 Dữ liệu cá nhân được hiện trong hỏi đáp công khai có được giới hạn không? [Completeness, Spec §FR-006]

## Requirement Clarity

- [ ] CHK004 Mốc 72 giờ có gắn với cùng giờ nhận phòng dùng tính hoàn tiền không? [Clarity, Spec §FR-011]
- [ ] CHK005 Trường hợp đúng 72 giờ có kết quả rõ ràng không? [Clarity, Spec §Edge Cases]
- [ ] CHK006 Loại nội dung bị chặn có được định nghĩa kiểm chứng được không? [Clarity, Spec §FR-004, §SC-003]

## Requirement Consistency

- [ ] CHK007 Quy tắc cho số điện thoại và email có giống nhau ở hai phía không? [Consistency, Spec §FR-011, §FR-013]
- [ ] CHK008 Trạng thái đơn không được mở có được nêu thống nhất ở mọi mục không? [Consistency, Spec §US-2, §A-03]

## Scenario & Edge Case Coverage

- [ ] CHK009 Việc dò thông tin qua tìm kiếm có được xử lý không? [Coverage, Spec §FR-014]
- [ ] CHK010 Việc gửi đồng thời có được nêu cho cả giới hạn câu hỏi và thông báo không? [Edge Case, Spec §Edge Cases]
- [ ] CHK011 Hồ sơ thiếu số điện thoại có được nêu không? [Edge Case, Spec §Edge Cases]

## Dependencies & Assumptions

- [ ] CHK012 Các đường lách chưa được chặn có được ghi nhận không? [Assumption, Spec §A-04]
- [ ] CHK013 Người dùng có việc gấp trước 72 giờ có được hướng dẫn kênh khác không? [Assumption, Spec §Assumptions]
