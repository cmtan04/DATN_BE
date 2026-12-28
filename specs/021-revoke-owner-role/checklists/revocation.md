# Revocation Checklist: Gỡ vai trò Chủ cơ sở

**Purpose**: Kiểm tra chất lượng yêu cầu về phân quyền, tiền và đồng thời trước khi code
**Created**: 2026-12-24
**Feature**: [spec.md](../spec.md)

**Note**: Người duyệt sở hữu checklist này. `[x]` nghĩa là yêu cầu được viết đạt chất lượng, không phải là code đã xong.

## Requirement Completeness

- [ ] CHK001 Mọi trạng thái đơn được tính là "chưa kết thúc" có được liệt kê đủ không? [Completeness, Spec §FR-004]
- [ ] CHK002 Mọi trạng thái khoản chi trả, kể cả lần chuyển thất bại, có quy tắc chặn hay không chặn không? [Completeness, Spec §FR-005]
- [ ] CHK003 Mọi thay đổi phải xảy ra cùng nhau có được liệt kê đủ không? [Completeness, Spec §FR-008]
- [ ] CHK004 Dữ liệu lịch sử phải giữ lại có được nêu đủ không? [Completeness, Spec §FR-014]

## Requirement Clarity

- [ ] CHK005 "Thu hồi phiên" có nói rõ phạm vi mọi thiết bị và kết nối thời gian thực không? [Clarity, Spec §FR-010]
- [ ] CHK006 Số tiền còn nợ có được yêu cầu nêu trước khi xác nhận không? [Clarity, Spec §FR-003, §FR-005]
- [ ] CHK007 Giới hạn và tính bắt buộc của lý do có đo được không? [Clarity, Spec §FR-002]

## Requirement Consistency

- [ ] CHK008 Quy tắc ẩn địa điểm có nhất quán giữa lúc gỡ và lúc được duyệt lại không? [Consistency, Spec §FR-009, §FR-013]
- [ ] CHK009 Quy tắc với tài khoản đang bị khóa có nhất quán với UC-09.2 không? [Consistency, Spec §Edge Cases]
- [ ] CHK010 Quyết định Q-01 có khớp giữa User Story 2, FR-005 và Decision log không? [Consistency]

## Scenario & Edge Case Coverage

- [ ] CHK011 Kết quả khi đặt phòng và gỡ cùng lúc có được định nghĩa không? [Coverage, Spec §FR-007, §SC-003]
- [ ] CHK012 Kết quả khi hai Quản trị viên cùng gỡ có được định nghĩa không? [Coverage, Spec §Edge Cases]
- [ ] CHK013 Đường khôi phục khi gỡ nhầm có được nêu không? [Recovery, Spec §Assumptions]
- [ ] CHK014 Cách người bị gỡ nhận khoản còn nợ có được nêu rõ hoặc chấp nhận là giới hạn không? [Gap, Spec §FR-005]

## Dependencies & Assumptions

- [ ] CHK015 A-01 đến A-05 đã được người dùng duyệt chưa? [Assumption, Spec §Decision log]
- [ ] CHK016 Giả định web và ứng dụng không cần sửa đã được đối chiếu chưa? [Assumption, Spec §Assumptions]

## Notes

- `/speckit-implement` đọc trạng thái checklist nhưng không tự đánh dấu.
