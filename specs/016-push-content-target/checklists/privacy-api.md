# Privacy & API Requirements Checklist: Thông báo đẩy có nội dung thật và mở đúng màn

**Purpose**: Kiểm tra chất lượng yêu cầu về riêng tư, hợp đồng dữ liệu và tương thích trước khi viết code
**Created**: 2026-12-23
**Feature**: [spec.md](../spec.md)

**Review Ownership**: Người duyệt đánh dấu `[x]` khi yêu cầu đã đủ rõ. Dấu này không có nghĩa là code đã xong.

## Requirement Completeness

- [ ] CHK001 Các loại thông báo có thông tin tài khoản đã được liệt kê đủ chưa? [Completeness, Spec §FR-002]
- [ ] CHK002 Mọi sự kiện của đơn cần mang mã đơn có được nêu tên không? [Completeness, Spec §US-2, §FR-006]
- [ ] CHK003 Những nơi trả hai mã có được liệt kê đủ không? [Completeness, Spec §FR-009]

## Requirement Clarity

- [ ] CHK004 Giới hạn độ dài và phần bị cắt có được nêu bằng con số không? [Clarity, Spec §FR-003]
- [ ] CHK005 Cách thể hiện mã trống ở danh sách và ở thông báo đẩy có rõ không? [Clarity, Spec §FR-009]

## Requirement Consistency

- [ ] CHK006 Việc thay câu chung có nhất quán với quy định cũ về dữ liệu nhạy cảm không? [Consistency, Spec §C-01]
- [ ] CHK007 Quy tắc cho Chủ cơ sở và Quản trị viên có thống nhất giữa kịch bản và yêu cầu không? [Consistency, Spec §US-2, §FR-007]

## Scenario & Edge Case Coverage

- [ ] CHK008 Thông báo cũ và phiên bản ứng dụng cũ có được nêu không? [Coverage, Spec §Edge Cases, §FR-012]
- [ ] CHK009 Trường hợp đơn hoặc địa điểm không còn có được nêu không? [Edge Case, Spec §Edge Cases]

## Dependencies & Assumptions

- [ ] CHK010 Việc nội dung hiện trên màn hình khóa có được ghi nhận là chủ ý không? [Assumption, Spec §Clarifications, §Assumptions]
- [ ] CHK011 Giả định mã đơn không cấp quyền xem có được nêu không? [Assumption, Spec §Assumptions]
