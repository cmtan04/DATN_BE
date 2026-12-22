# Specification Analysis Report — UC-02

Ngày rà soát 2026-12-17 · 002-uc02-notification-management

Hai lượt rà soát độc lập, chỉ đọc, dùng skill speckit-analyze của be-datn. Lượt đầu phát hiện 1 nghiêm trọng, 3 cao, 4 trung bình và 1 thấp. Biên tập lại tài liệu ở vòng lập kế hoạch theo flow đầy đủ, sau đó một reviewer mới kiểm tra lại. Lượt hai xác nhận các phát hiện dưới đây đã được xử lý, không còn mục nghiêm trọng hoặc cao.

| ID | Nhóm | Mức độ ban đầu | Xử lý đã được kiểm tra lại |
| --- | --- | --- | --- |
| D1 | Constitution | CRITICAL | T015/T019 và kế hoạch yêu cầu row-skip lock, giao dịch riêng từng đơn và kiểm thử hai worker cùng chạy |
| E1 | Độ bao phủ trường dữ liệu | HIGH | Viết rõ từng Entity.field theo mô hình canonical trong T003/T004 và các task sử dụng |
| F1 | Quyền nhận FCM | HIGH | Kiểm tra lại liên kết trước gửi và phiên bản khi vô hiệu hóa. Bản push đã được nhà cung cấp chấp nhận có thể đến muộn, nội dung chung và đọc chi tiết theo quyền phiên hiện hành |
| C1 | Tính nhất quán thanh toán | HIGH | Callback hợp lệ đến muộn giữ bằng chứng PayOS và không phát thanh toán thành công nếu đơn không có chuyển trạng thái xác nhận hợp lệ. Nếu cần đổi chính sách, chuyển qua cổng payment |
| C2 | Ranh giới nghiệp vụ | MEDIUM | UC-02 giữ cutoff hết hạn đang dùng. Chênh lệch 17 phút hiện tại và 10 phút SRS ghi nhận cho UC-04 |
| F2 | Phản hồi đánh giá | MEDIUM | FR-006 khớp quy tắc thông báo lần phản hồi đầu tại task và ma trận |
| C3 | Hướng dẫn và điều kiện đóng | MEDIUM | Bổ sung lệnh lint không sửa có thể chạy và yêu cầu lint toàn repo qua để đóng backend |
| C4 | Khôi phục migration | MEDIUM | Bổ sung nhận diện trạng thái từng bảng, mô phỏng gián đoạn giữa hai ALTER và chạy lại |
| A1 | Trạng thái checklist | LOW | Ghi rõ 12/16 là bản nháp, 16/16 sau hai lựa chọn |

## Coverage Summary

| Yêu cầu | Task tiêu biểu |
| --- | --- |
| FR-001 / SC-001 | T003, T005–T009 |
| FR-002 | T006–T009 |
| FR-003 / SC-002 | T010–T012 |
| FR-004 / SC-003 | T013, T016, T024, T031 |
| FR-005 / SC-004 | T014–T024 |
| FR-006 | T014, T017–T023 |
| FR-007 | T004, T005, T025–T028, T030 |
| FR-008 | T025, T029–T030 |
| FR-009 | T004, T025–T027, T029–T030 |
| FR-010 | T002–T005, T013–T020, T022–T023, T025–T031 |
| SC-005 | T002, T025–T026, T030–T032 |

## Constrained-Field Coverage

| Đối tượng | Nguồn chuẩn | Task có trích dẫn triển khai |
| --- | --- | --- |
| TBNotification.id, TBNotification.userId, TBNotification.title, TBNotification.message, TBNotification.isRead, TBNotification.createdAt, TBNotification.updatedAt, TBNotification.deletedAt, TBNotification.type, TBNotification.eventKey | [Mô hình dữ liệu](data-model.md) | T003; T008, T012, T017 |
| TBUserDeviceToken.id, TBUserDeviceToken.userId, TBUserDeviceToken.platform, TBUserDeviceToken.token, TBUserDeviceToken.provider, TBUserDeviceToken.registrationVersion, TBUserDeviceToken.deletedAt | [Mô hình dữ liệu](data-model.md) | T004; T027 |

**Metrics**. 32 task, 4 user story, 15/15 yêu cầu và tiêu chí có task, 17/17 trường có trích dẫn định danh đầy đủ. Q-01 và Q-02 đã chốt phương án A. Checklist đặc tả 16/16, checklist security-api 0/18 do người duyệt giữ quyền đánh dấu. Công việc này chỉ rà tài liệu; chưa có kết quả chạy app, test, lint hoặc migration.

**Next Actions**. Trình [đặc tả](spec.md), [kế hoạch](plan.md), [checklist bảo mật và API](checklists/security-api.md) và [tasks](tasks.md) tại Gate 2. Chỉ bắt đầu implement sau khi được duyệt. Duyệt và các bước xác minh riêng cho phạm vi ảnh hưởng auth/payment, protected files, migration và môi trường kiểm thử vẫn theo quy tắc của repo.
