# Money Transfer Checklist: Hoàn cọc và chi trả tự động

**Purpose**: Kiểm tra chất lượng yêu cầu về chuyển tiền, chống trùng và quyền hạn trước khi viết code
**Created**: 2026-12-22
**Feature**: [spec.md](../spec.md)

**Review Ownership**: Người duyệt đánh dấu `[x]` khi yêu cầu đã đủ rõ. Dấu này không có nghĩa là code đã xong.

## Requirement Completeness

- [ ] CHK001 Mọi trạng thái của yêu cầu hoàn cọc và mọi bước chuyển được phép đã được nêu chưa? [Completeness, Spec §Key Entities]
- [ ] CHK002 Lối ra cho khoản thất bại đã được nêu đủ cho từng nguyên nhân chưa? [Completeness, Spec §FR-011]
- [ ] CHK003 Yêu cầu có nêu nội dung lịch sử phải lưu cho mỗi lần chuyển không? [Completeness, Spec §FR-014]
- [ ] CHK004 Hành vi khi cổng chi chưa được cấu hình có được nêu không? [Completeness, Spec §Edge Cases]

## Requirement Clarity

- [ ] CHK005 "Duyệt toàn bộ" có được giới hạn rõ là đúng tập khoản đã xem không? [Clarity, Spec §FR-005]
- [ ] CHK006 Ranh giới giữa "thất bại" và "không rõ kết quả" có rõ không? [Clarity, Spec §FR-008]
- [ ] CHK007 Thời điểm chốt số tiền và tài khoản nhận có được xác định duy nhất không? [Clarity, Spec §FR-006]
- [ ] CHK008 Khi nào được coi là lệnh treo và ai được báo có rõ không? [Clarity, Spec §US-3]

## Requirement Consistency

- [ ] CHK009 Quyền chọn ngân hàng của Quản trị viên có nhất quán với quy tắc không được đổi tài khoản nhận không? [Consistency, Spec §FR-016, §FR-023]
- [ ] CHK010 Quy tắc cho khoản của Chủ cơ sở có nhất quán với hoàn cọc không? [Consistency, Spec §FR-020, §FR-021]
- [ ] CHK011 Thông tin khách nhìn thấy có nhất quán giữa đang chuyển, chuyển lỗi và cần cập nhật tài khoản không? [Consistency, Spec §Edge Cases]

## Acceptance Criteria Quality

- [ ] CHK012 Yêu cầu không chuyển hai lần có tiêu chí đo được không? [Measurability, Spec §SC-002]
- [ ] CHK013 Thời gian cập nhật kết quả có được định lượng không? [Measurability, Spec §SC-003]
- [ ] CHK014 Việc đối soát tổng tiền có tiêu chí đo được không? [Measurability, Spec §SC-005]

## Scenario & Edge Case Coverage

- [ ] CHK015 Có đủ kịch bản mất kết nối trước và sau khi cổng chi nhận lệnh không? [Coverage, Spec §US-3]
- [ ] CHK016 Có kịch bản máy chủ dừng giữa chừng không? [Recovery, Spec §US-3]
- [ ] CHK017 Có kịch bản thiếu số dư và vượt hạn mức không? [Edge Case, Spec §US-2, §Edge Cases]
- [ ] CHK018 Trường hợp tiền bị trả lại sau khi đã báo thành công có được nêu là ngoài phạm vi không? [Edge Case, Spec §Assumptions]
- [ ] CHK019 Có nêu cách xử lý khi khách không cập nhật tài khoản không? [Coverage, Spec §Edge Cases]

## Non-Functional Requirements

- [ ] CHK020 Yêu cầu che số tài khoản và khóa kết nối có phủ cả nhật ký và thông báo không? [Security, Spec §FR-018]
- [ ] CHK021 Quyền duyệt và quyền xem số dư có được giới hạn rõ không? [Security, Spec §FR-001]

## Dependencies & Assumptions

- [ ] CHK022 Việc không có môi trường thử và người chịu trách nhiệm chạy thử tiền thật có được ghi rõ không? [Assumption, Spec §Assumptions]
- [ ] CHK023 Ứng dụng bản cũ có yêu cầu tương thích rõ ràng không? [Dependency, Spec §FR-017]
- [ ] CHK024 Phí và hạn mức của cổng chi đã được ghi là chưa xác nhận chưa? [Assumption, Spec §Assumptions]

## Bổ sung sau lần soát độc lập

- [ ] CHK025 Có nêu ai được kết luận lệnh không rõ kết quả và dựa trên bằng chứng nào không? [Recovery, Spec §FR-024]
- [ ] CHK026 Việc chuyển tay và chuyển tự động cùng một khoản có được loại trừ rõ cho cả hai loại không? [Consistency, Spec §FR-021, §FR-025]
- [ ] CHK027 Rủi ro chuyển đúng số tài khoản nhưng sai người đã được nêu và chấp nhận chưa? [Assumption, Spec §FR-026, §A-10]
- [ ] CHK028 Nguồn chuẩn của mã ngân hàng có được xác định không? [Dependency, Spec §FR-027]
