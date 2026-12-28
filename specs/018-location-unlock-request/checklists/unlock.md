# Unlock Requirements Checklist: Yêu cầu mở khóa và sửa địa điểm đang bị khóa

**Purpose**: Kiểm tra chất lượng yêu cầu về quyền truy cập, trạng thái và đồng thời trước khi viết code
**Created**: 2026-12-23
**Feature**: [spec.md](../spec.md)

**Review Ownership**: Người duyệt đánh dấu `[x]` khi yêu cầu đã đủ rõ. Dấu này không có nghĩa là code đã xong.

## Requirement Completeness

- [x] CHK001 Mọi trạng thái của yêu cầu và cách chuyển giữa chúng đã được nêu hết chưa? [Completeness, Spec §Key Entities, §US-3]
- [x] CHK002 Có nêu rõ ai nhận thông báo ở từng sự kiện không? [Completeness, Spec §FR-008, §FR-011, §FR-012]
- [x] CHK003 Những gì chủ cơ sở sửa được khi bị khóa, và điều duy nhất không được, có rõ không? [Completeness, Spec §FR-003, §US-1]

## Requirement Clarity

- [x] CHK004 "Lần khóa hiện tại" có được định nghĩa đủ để biết yêu cầu cũ có hiện hay không? [Clarity, Spec §US-2]
- [x] CHK005 Giới hạn độ dài và bắt buộc của lời nhắn, lý do từ chối có cụ thể không? [Clarity, Spec §FR-006, §FR-012]
- [x] CHK006 Quy tắc ảnh, video và ảnh bìa có đủ rõ để không cần đoán không? [Clarity, Spec §FR-015, §FR-016]

## Requirement Consistency

- [x] CHK007 Yêu cầu khách không thấy thông tin khóa có thống nhất với phần chi tiết cho chủ cơ sở và Quản trị viên không? [Consistency, Spec §FR-002, §FR-004]
- [x] CHK008 Trạng thái ẩn sau khi mở khóa có thống nhất giữa các mục không? [Consistency, Spec §Edge Cases, §Decision log A-02]

## Scenario & Edge Case Coverage

- [x] CHK009 Các thao tác đồng thời (gửi, mở khóa, từ chối) có kết quả mong đợi rõ ràng không? [Coverage, Spec §Edge Cases, §FR-007]
- [x] CHK010 Địa điểm bị khóa từ trước tính năng có được nêu không? [Edge Case, Spec §Edge Cases]
- [x] CHK011 Dữ liệu cũ không theo quy tắc video mới có được nêu không? [Edge Case, Spec §Edge Cases]

## Acceptance Criteria Quality

- [x] CHK012 Các tiêu chí thành công có đo được bằng số không? [Measurability, Spec §SC-001 đến §SC-005]

## Dependencies & Assumptions

- [x] CHK013 A-05 đến A-08 và C-01 có được người duyệt chấp nhận không? [Assumption, Spec §Decision log]
