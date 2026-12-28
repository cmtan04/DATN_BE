# Security & API Requirements Checklist: Yêu cầu mở khóa tài khoản

**Purpose**: Kiểm tra chất lượng yêu cầu về xác minh, lộ thông tin, trạng thái và đồng thời trước khi viết code
**Created**: 2026-12-24
**Feature**: [spec.md](../spec.md)

**Review Ownership**: Người duyệt đánh dấu `[x]` khi yêu cầu đã đủ rõ. Dấu này không có nghĩa là code đã xong.

## Requirement Completeness

- [x] CHK001 Cách xác minh người gửi khi không có phiên đã được nêu rõ chưa? [Completeness, Spec §FR-004, §A-01]
- [x] CHK002 Mọi trạng thái của yêu cầu và cách chuyển giữa chúng đã được nêu hết chưa, kể cả khi tài khoản ngừng hoạt động? [Completeness, Spec §Key Entities, §Edge Cases]
- [x] CHK003 Có nêu rõ ai được báo, qua kênh nào, ở từng sự kiện không? [Completeness, Spec §FR-008, §FR-013]

## Requirement Clarity

- [x] CHK004 Những thông tin không được lộ khi sai email hoặc mật khẩu có được liệt kê cụ thể không? [Clarity, Spec §FR-003]
- [x] CHK005 Giới hạn số lần gửi có mức cụ thể hoặc mốc so sánh rõ không? [Clarity, Spec §FR-007]
- [x] CHK006 "Lần khóa hiện tại" có đủ rõ để biết yêu cầu cũ có hiện hay không? [Clarity, Spec §FR-002, §US-2]
- [x] CHK007 Độ dài và tính bắt buộc của lý do khóa, lời nhắn, lý do từ chối có cụ thể không? [Clarity, Spec §FR-001, §FR-004, §FR-011]

## Requirement Consistency

- [x] CHK008 Yêu cầu bắt buộc lý do khóa có thống nhất với SRS, và ảnh hưởng tới CMS hiện tại có được nêu không? [Consistency, Spec §FR-001, §C-01]
- [x] CHK009 Việc gửi yêu cầu không cấp phiên có thống nhất với việc khóa hủy mọi phiên không? [Consistency, Spec §FR-004, §FR-014]

## Scenario & Edge Case Coverage

- [x] CHK010 Các thao tác đồng thời (gửi, mở khóa, từ chối) có kết quả mong đợi rõ ràng không? [Coverage, Spec §Edge Cases, §FR-006]
- [x] CHK011 Tài khoản khóa từ trước, khóa lại và quên mật khẩu có được nêu không? [Edge Case, Spec §Edge Cases]
- [x] CHK012 Hành vi khi gửi email lỗi có được nêu không? [Exception Flow, Spec §FR-013]

## Acceptance Criteria Quality

- [x] CHK013 Các tiêu chí thành công có đo được bằng số không? [Measurability, Spec §SC-001 đến §SC-006]

## Dependencies & Assumptions

- [x] CHK014 A-01 đến A-06, C-01 và C-02 có được người duyệt chấp nhận không? [Assumption, Spec §Decision log]

## Notes

- Người dùng duyệt ở GATE 2, 2026-12-24.
