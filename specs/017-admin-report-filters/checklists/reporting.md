# Reporting Requirements Checklist: Tài khoản mới và lọc thống kê Admin

**Purpose**: Kiểm tra chất lượng yêu cầu về tính đúng, nhất quán của số liệu trước khi viết code
**Created**: 2026-12-23
**Feature**: [spec.md](../spec.md)

**Review Ownership**: Người duyệt đánh dấu `[x]` khi yêu cầu đã đủ rõ. Dấu này không có nghĩa là code đã xong.

## Requirement Completeness

- [x] CHK001 Mọi số theo bộ lọc và không theo bộ lọc đã được liệt kê hết chưa? [Completeness, Spec §FR-004, §FR-005]
- [x] CHK002 Ba nơi dùng bộ lọc (tổng quan, báo cáo, CSV) có được nêu đủ không? [Completeness, Spec §FR-003]

## Requirement Clarity

- [x] CHK003 "Khách mới" có đủ điều kiện để hai người đếm ra cùng một số không? [Clarity, Spec §FR-001]
- [x] CHK004 "Chủ cơ sở mới" có gắn với một mốc thời gian duy nhất không? [Clarity, Spec §FR-002]
- [x] CHK005 Khi nào hai tên tỉnh được coi là một có rõ không? [Clarity, Spec §Edge Cases]

## Requirement Consistency

- [x] CHK006 Ranh giới ngày của tài khoản mới có giống doanh thu không? [Consistency, Spec §Edge Cases]
- [x] CHK007 Cách tính địa điểm đã xóa có thống nhất giữa lúc lọc và không lọc không? [Consistency, Spec §Edge Cases, §SC-001]

## Scenario & Edge Case Coverage

- [x] CHK008 Trường hợp bộ lọc không khớp gì có phân biệt với không lọc không? [Coverage, Spec §US-2]
- [x] CHK009 Địa điểm chưa có loại hình có được nêu không? [Edge Case, Spec §Edge Cases]
- [x] CHK010 Bộ lọc sai định dạng và giá trị không tồn tại có kết quả khác nhau rõ ràng không? [Coverage, Spec §FR-010]

## Acceptance Criteria Quality

- [x] CHK011 Yêu cầu giữ nguyên số cũ có đo được không? [Measurability, Spec §FR-007, §SC-003]
- [x] CHK012 Yêu cầu tốc độ có nêu lượng dữ liệu và thời gian không? [Measurability, Spec §SC-004]

## Dependencies & Assumptions

- [x] CHK013 A-05, A-06, A-07, A-08 có được người duyệt chấp nhận không? [Assumption, Spec §Decision log]
