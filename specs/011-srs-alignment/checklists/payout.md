# Payout & Money Checklist: Khớp nghiệp vụ với SRS và chi trả phí hủy

**Purpose**: Kiểm tra chất lượng yêu cầu về tiền, chi trả và thông tin ngân hàng trước khi viết code
**Created**: 2026-12-22
**Feature**: [spec.md](../spec.md)

**Review Ownership**: Người duyệt đánh dấu `[x]` khi yêu cầu đã đủ rõ. Dấu này không có nghĩa là code đã xong.

## Requirement Completeness

- [ ] CHK001 Mọi trạng thái của khoản chi trả và mọi bước chuyển được phép đã được nêu chưa? [Completeness, Spec §FR-022]
- [ ] CHK002 Yêu cầu có nêu ai được xử lý khoản bị bỏ dở không? [Completeness, Spec §FR-024]
- [ ] CHK003 Yêu cầu có nêu việc cần làm khi Chủ cơ sở chưa có tài khoản không? [Completeness, Spec §US-7]

## Requirement Clarity

- [ ] CHK004 Thời điểm chốt tài khoản nhận tiền có được xác định duy nhất không? [Clarity, Spec §FR-023]
- [ ] CHK005 Quy tắc chia phí hủy lẻ đồng có rõ ai nhận phần dư không? [Clarity, Spec §Edge Cases]
- [ ] CHK006 Thời điểm ghi nhận của từng phần doanh thu có rõ không? [Clarity, Spec §FR-006, §FR-011]

## Requirement Consistency

- [ ] CHK007 Tiền hoàn, phần Chủ cơ sở và phần nền tảng có luôn cộng bằng tiền cọc trong mọi mốc hủy không? [Consistency, Spec §SC-008]
- [ ] CHK008 Cách xử lý khi từ chối hoàn tiền có nhất quán với khoản chi trả của cùng đơn không? [Consistency, Spec §FR-014, §Edge Cases]

## Acceptance Criteria Quality

- [ ] CHK009 Yêu cầu chống chuyển hai lần có tiêu chí đo được không? [Measurability, Spec §SC-006]
- [ ] CHK010 Yêu cầu chống lẫn tài khoản có tiêu chí đo được không? [Measurability, Spec §SC-007]

## Scenario & Edge Case Coverage

- [ ] CHK011 Có đủ kịch bản đổi tài khoản trước, trong và sau khi bắt đầu chuyển không? [Coverage, Spec §US-6, §US-7]
- [ ] CHK012 Có kịch bản màn hình cũ gửi xác nhận của lần trước không? [Coverage, Spec §FR-025]
- [ ] CHK013 Trường hợp khách không đến mà không hủy đã được nêu rõ là ngoài phạm vi chưa? [Edge Case, Spec §Edge Cases]

- [ ] CHK018 Có yêu cầu giữ lịch sử khi khoản bị trả lại không? [Recovery, Spec §FR-031, §FR-032]
- [ ] CHK019 Số phận của khoản bị từ chối hoàn đã được người dùng xác nhận chưa? [Ambiguity, Spec §A-14]

## Non-Functional Requirements

- [ ] CHK014 Nơi được và không được hiện số tài khoản đầy đủ có được liệt kê không? [Security, Spec §FR-029]
- [ ] CHK015 Việc đổi tài khoản khi phiên đăng nhập bị chiếm có yêu cầu bảo vệ không? [Security, Spec §FR-021]

## Dependencies & Assumptions

- [ ] CHK016 Các mục ASSUMED trong Decision log đã được người dùng xác nhận chưa? [Assumption]
- [ ] CHK017 Phần nằm ngoài SRS đã được ghi nhận để cập nhật quyển đồ án chưa? [Conflict, Spec §C-13]
