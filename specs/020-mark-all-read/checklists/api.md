# API & Data Scope Requirements Checklist: Đánh dấu tất cả thông báo là đã đọc

**Purpose**: Kiểm tra chất lượng yêu cầu về phạm vi dữ liệu, quyền và phản hồi trước khi viết code
**Created**: 2026-12-24
**Feature**: [spec.md](../spec.md)

**Review Ownership**: Người duyệt đánh dấu `[x]` khi yêu cầu đã đủ rõ. Dấu này không có nghĩa là code đã xong.

## Requirement Completeness

- [ ] CHK001 Phạm vi của "tất cả" có nêu rõ thông báo chưa tải về không? [Completeness, Spec §FR-001]
- [ ] CHK002 Kết quả trả về có được quy định cho cả trường hợp không còn gì để đánh dấu không? [Completeness, Spec §FR-004, §FR-005]

## Requirement Clarity

- [ ] CHK003 Cách xử lý thông báo chung của hai phía có rõ không? [Clarity, Spec §US-2]
- [ ] CHK004 Nguồn xác định người dùng và phía có được nêu không? [Clarity, Spec §FR-003]

## Requirement Consistency

- [ ] CHK005 Quy tắc phía có nhất quán với 019 không? [Consistency, Spec §FR-002]
- [ ] CHK006 Hành vi với tab khác có nhất quán với đánh dấu từng cái không? [Consistency, Spec §Assumptions]

## Acceptance Criteria Quality

- [ ] CHK007 Mục tiêu tốc độ có số lượng và thời gian đo được không? [Measurability, Spec §SC-003]

## Scenario & Edge Case Coverage

- [ ] CHK008 Thông báo đến cùng lúc với thao tác có hành vi rõ không? [Edge Case, Spec §A-01]
- [ ] CHK009 Bấm lặp lại và phiên hết hạn có được nêu không? [Coverage, Spec §Edge Cases]

## Dependencies & Assumptions

- [ ] CHK010 Việc không hỏi lại và không hoàn tác có được ghi nhận và chờ duyệt không? [Assumption, Spec §A-03]
