# Session Handoff Task Checklist — `be-datn`

- **Updated**: `2026-12-18`
- **Branch**: `003-uc03-location-discovery`
- **Audit Doc**: [usecase-audit.md](usecase-audit.md) (`16 PASS / 14 PARTIAL / 3 MISMATCH / 13 MISSING`)
- **Gap Doc**: [gap-analysis.md](gap-analysis.md)
- **Constitution**: [constitution.md](../.specify/memory/constitution.md) (`v1.0.0`)

## Project Rules & User Decisions (Carry Forward)

1. **Execution Strategy**: Implement & verify **by Use Case group** (`UC-01` .. `UC-10`), **BE first -> Client repos (`cms-datn`, `fe-datn`, `mobile-app`)** following `speckit-flow-full`.
2. **PASS Definition**: A Use Case is `[PASS]` **ONLY** when both internal unit tests AND end-to-end (E2E) tests pass after the final edit.
3. **Test Retention Override (`d:\DATN`)**: User explicitly approved **retaining and committing all newly created test files** (`*.spec.ts`, `test/jest-e2e.json`, `test/*.e2e-spec.ts`) as well as `"test"` / `"test:e2e"` scripts in `package.json`.
4. **Git & Protected Files**: Never auto-`git push`; ask before modifying protected config files (`tsconfig.json`, `eslint.config.mjs`, `.env`, etc.).
5. **UC-01 Clarified Business Decisions (`Q-01`–`Q-03`)**:
   - `Q-01`: Sign-in omitting `audience` defaults to `'client'` (blocks `ADMIN` on `'client'`, blocks `USER` on `'cms'`, blocks `'client'` Owner tokens on CMS routes); `'cms'` issued only when explicitly requested.
   - `Q-02`: `UC-01.7` supports both logged-in Customer upgrade (`POST /users/me/owner-request`) and unauthenticated visitor direct sign-up (`POST /auth/owner-register`) with 6-digit `OWN` Email OTP; `businessName` & `businessAddress` required, `identityDocUrl` & `description` optional.
   - `Q-03`: `UC-01.4` personal profile sticks to Tuần 5 ERD (`fullName`, `phoneNumber`, `avatarUrl` only — no `bio` field).

## Roadmap & Task Checklist (`be-datn`)

- [x] Bootstrap Spec Kit, `constitution.md` (`v1.0.0`), `docs/gap-analysis.md`, `docs/usecase-audit.md`
- [x] **UC-01 (`UC-01.1`–`UC-01.7`) — Quản lý tài khoản cá nhân** -> `[PASS]` (commit `0e42306` on `001-uc01-account-management`)
  - Contract: [uc01-auth-user-otp.md](file:///d:/DATN/CODE/be-datn/specs/001-uc01-account-management/contracts/uc01-auth-user-otp.md)
  - Verification: `npm run build` (`0`), `npx eslint` on UC-01 `src/` files (`0`), `npm test -- --runInBand` (`7/7` suites, `36/36` tests), `npm run test:e2e -- --runInBand` (`1/1` suite, `6/6` mocked + `1` live gated), Live MySQL+SMTP E2E (`LIVE_E2E=1` `test/uc01-live-db.e2e-spec.ts`: `1/1` passed), Independent Spec Reviewer `APPROVED`.
  - Lint toàn repo được xử lý trong UC-02.
- [x] **UC-02 (`UC-02.1`–`UC-02.4`) — Quản lý thông báo** → `[PASS]` backend. Nghiệm thu nhận FCM trên Android/iOS thuộc đợt tích hợp mobile.
- [x] **UC-03 (`UC-03.1`–`UC-03.5`) — Tìm kiếm & khám phá địa điểm** -> `[PASS]` (`003-uc03-location-discovery`; contract: [uc03-location-discovery.md](file:///d:/DATN/CODE/be-datn/specs/003-uc03-location-discovery/contracts/uc03-location-discovery.md); `eslint --max-warnings=0`, `npm run build`, `npm test -- --runInBand` `15/15` suites / `77/77` tests, `npm run test:e2e -- --runInBand` `3/3` mocked suites / `20/20` tests, `LIVE_E2E=1` `test/uc03-live-db.e2e-spec.ts` `1/1` passed against temp MySQL 3306 + migrations, Independent Spec Reviewer `APPROVED`). Next client integration: `fe-datn` -> `mobile-app` UC-03.
- [ ] **NEXT (BE) -> UC-04 (`UC-04.1`–`UC-04.5`) — Đặt phòng & thanh toán VietQR/PayOS** (`MISMATCH`: `4.1`, `4.3`, `4.4`; `PARTIAL`: `4.2`, `4.5`)
- [ ] **UC-05 (`UC-05.1`–`UC-05.3`) — Vé QR & Check-in / Check-out** (`MISSING`: `5.1`, `5.2`, `5.3`)
- [ ] **UC-06 (`UC-06.1`–`UC-06.4`) — Đánh giá & Báo cáo vi phạm** (`PARTIAL`: `6.1`, `6.2`, `6.4`; `MISSING`: `6.3`)
- [ ] **UC-07 (`UC-07.1`–`UC-07.7`) — Quản lý cơ sở kinh doanh (Owner)** (`PARTIAL`: `7.1`–`7.4`; `MISSING`: `7.5`–`7.7`)
- [ ] **UC-08 (`UC-08.1`–`UC-08.3`) — Thống kê & Xuất báo cáo** (`MISSING`: `8.1`–`8.3`)
- [ ] **UC-09 (`UC-09.1`–`UC-09.4`) — Quản lý người dùng & duyệt Owner (Admin)** (`MISSING`: `9.1`, `9.2`; `PARTIAL`: `9.3`, `9.4`)
- [ ] **UC-10 (`UC-10.1`–`UC-10.4`) — Kiểm duyệt hệ thống & Đối soát hoàn tiền (Admin)** (`PARTIAL`: `10.1`–`10.3`; `MISSING`: `10.4`)

## Kiểm chứng UC-02 · 2026-12-18

- **Build và lint**. `npm run build`, `npm run lint`, ESLint toàn repo ở chế độ kiểm tra với `--max-warnings=0` và `tsc -p tsconfig.test.json --noEmit --incremental false` đều đạt. Ngoại lệ cho mock Jest áp dụng trong test, với dự án TypeScript riêng.
- **Unit/E2E**. 59 unit test trong 12 suite và 20 E2E trong 3 suite đạt. 5 E2E chạy trên schema MySQL 8.0.46 tạm, bao gồm migration, rollback, replay và tranh chấp giữa hết hạn giữ chỗ với callback PayOS. E2E MySQL+SMTP live cũ của UC-01 được bỏ qua trong lượt này.
- **Live full-stack**. HTTP và SSE qua NestJS thật, kết nối MySQL 8.0.46 cổng 3306. Áp dụng 14 migration vào schema riêng. Xác minh danh sách và bộ đếm, đánh dấu đọc lặp và phân quyền, nhận và tìm lại thông báo nộp/duyệt hồ sơ sau reconnect, thu hồi phiên SSE, đăng ký và đăng ký lại thiết bị iOS/Android. Dùng ba tài khoản tiền tố e2e- và xác nhận đã xóa schema sau lượt chạy. Nghiệm thu tiếp nhận FCM thật ở đợt mobile.
- **Mẫu đo local**. Fixture HTTP trên loopback cho REST trung bình 10 ms (5 mẫu) và SSE 2 ms (1 mẫu từ lúc phát sự kiện đến lúc client nhận). Cần đo tải trên môi trường nghiệm thu khi triển khai.
- **SSE và thanh toán**. Khi thu hồi phiên đúng lúc SSE bắt tay, phản hồi có thể đã gửi HTTP 200 trước khi luồng đóng. Luồng không chuyển thông báo. Callback PayOS hợp lệ đến sau khi đơn đóng được ghi để đối soát, giữ nguyên trạng thái đơn.
- **Push**. E2E kiểm chứng đăng ký và unit test mô phỏng adapter FCM. Xác nhận thiết bị dùng FCM thật thuộc đợt Android/iOS. [Hướng dẫn kiểm chứng](../specs/002-uc02-notification-management/quickstart.md)

```text
[ADLC] Evidence — N/A · feature 002-uc02-notification-management · 2026-12-18
Progress   : 34/34 tasks · mobile device acceptance tracked separately
Tests      : 79 passed / 0 failed · unit line coverage 30.10% (changed src files: 36.58%)
UI         : N/A — no UI AC
Decisions  : Q-01 and Q-02 resolved (A); Gate 2 and reviewer checklist signed off
Self-review: 0 blockers · 1 follow-up for SSE handshake status
Spec       : specs/002-uc02-notification-management/spec.md (this commit)
```
