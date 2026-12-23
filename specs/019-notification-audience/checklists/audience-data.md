# Audience & Data Requirements Checklist: Tách thông báo quản lý khỏi app và web

**Purpose**: Kiểm tra chất lượng yêu cầu về phân phía, quyền xem và nâng cấp dữ liệu trước khi viết code
**Created**: 2026-12-24
**Feature**: [spec.md](../spec.md)

**Review Ownership**: Người duyệt đánh dấu `[x]` khi yêu cầu đã đủ rõ. Dấu này không có nghĩa là code đã xong.

## Requirement Completeness

- [ ] CHK001 Mọi loại thông báo hiện có đều được xếp phía chưa? [Completeness, Spec §Xếp phía]
- [ ] CHK002 Mọi nơi người dùng thấy thông báo (danh sách, bộ đếm, luồng trực tiếp, đẩy) đều có yêu cầu lọc chưa? [Completeness, Spec §FR-003, §FR-004, §FR-007]

## Requirement Clarity

- [ ] CHK003 Loại dùng chung cho khách và Chủ cơ sở có tiêu chí tách rõ không? [Clarity, Spec §Xếp phía]
- [ ] CHK004 Nguồn xác định phía đang đăng nhập có được nêu rõ không? [Clarity, Spec §FR-005]

## Requirement Consistency

- [ ] CHK005 Việc bỏ đẩy có nhất quán với quy định đẩy của 016 và 018 không? [Consistency, Spec §C-01, §C-02]
- [ ] CHK006 Quy tắc cho CMS có nhất quán với quy tắc cho app và web không? [Consistency, Spec §US-2, §A-01]

## Scenario & Edge Case Coverage

- [ ] CHK007 Hành vi khi thao tác lên thông báo của phía kia có được nêu không? [Coverage, Spec §FR-006]
- [ ] CHK008 Thông báo cũ không xác định được phía có hành vi rõ không? [Edge Case, Spec §FR-008]
- [ ] CHK009 Yêu cầu chạy lại và hoàn tác nâng cấp có được nêu không? [Recovery, Spec §FR-009]

## Dependencies & Assumptions

- [ ] CHK010 Hệ quả mất cảnh báo trên điện thoại có được ghi nhận và chờ duyệt không? [Assumption, Spec §Q-01, §A-02]
- [ ] CHK011 Thứ tự nâng cấp dữ liệu và phát hành có được nêu không? [Dependency, Spec §Assumptions]
