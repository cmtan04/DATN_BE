# Session Handoff Task Checklist — `be-datn`

- **Updated**: `2026-12-24`
- **Branch**: `023-account-unlock-request`
- **Audit Doc**: [usecase-audit.md](usecase-audit.md) (`47 PASS / 0 PARTIAL / 0 MISMATCH / 0 MISSING` — **100% Backend Complete!**)
- **Gap Doc**: [gap-analysis.md](gap-analysis.md)
- **Constitution**: [constitution.md](../.specify/memory/constitution.md) (`v1.5.0`)

## Project Rules & User Decisions (Carry Forward)

1. **Execution Strategy**: Implement & verify **by Use Case group** (`UC-01` .. `UC-10`), **BE first -> Client repos (`cms-datn`, `fe-datn`, `mobile-app`)** following `speckit-flow-full`.
2. **PASS Definition**: A Use Case reaches `[PASS]` after unit tests, mocked E2E, live full-stack E2E, lint/build/typecheck and independent review all pass on the final changes.
3. **Test Retention Override (`d:\DATN`)**: User explicitly approved **retaining and committing all newly created test files** (`*.spec.ts`, `test/jest-e2e.json`, `test/*.e2e-spec.ts`) as well as `"test"` / `"test:e2e"` scripts in `package.json`.
4. **Git & Protected Files**: Never auto-`git push`; ask before modifying protected config files (`tsconfig.json`, `eslint.config.mjs`, `.env`, etc.).
5. **UC-01 Clarified Business Decisions (`Q-01`–`Q-03`)**:
   - `Q-01`: Sign-in omitting `audience` defaults to `'client'` (blocks `ADMIN` on `'client'`, blocks `USER` on `'cms'`, blocks `'client'` Owner tokens on CMS routes); `'cms'` issued only when explicitly requested.
   - `Q-02`: `UC-01.7` supports both logged-in Customer upgrade (`POST /users/me/owner-request`, **no OTP required** — finalized `2026-12-21` to match `fe-datn` `5c02d65`) and unauthenticated visitor direct sign-up (`POST /auth/owner-register`, mandatory 6-digit `OWN` Email OTP); `businessName` & `businessAddress` required, `identityDocUrl` & `description` optional.
   - `Q-03`: `UC-01.4` personal profile sticks to Tuần 5 ERD (`fullName`, `phoneNumber`, `avatarUrl` only — no `bio` field).
6. **Post-UI-Freeze Audit (`2026-12-21`)**: No runtime mock data or stub mode exists in `be-datn` `src/` (FCM gated by `UC02_FCM_ENABLED`). Refreshed stale entries in `usecase-audit.md` and `gap-analysis.md`.

## Roadmap & Task Checklist (`be-datn`)

- [x] Bootstrap Spec Kit, `constitution.md` (`v1.0.0`), `docs/gap-analysis.md`, `docs/usecase-audit.md`
- [x] **UC-01 (`UC-01.1`–`UC-01.7`) — Quản lý tài khoản cá nhân** -> `[PASS]` (commit `0e42306` on `001-uc01-account-management`)
  - Contract: [uc01-auth-user-otp.md](file:///d:/DATN/CODE/be-datn/specs/001-uc01-account-management/contracts/uc01-auth-user-otp.md)
  - Verification: `npm run build` (`0`), `npx eslint` on UC-01 `src/` files (`0`), `npm test -- --runInBand` (`7/7` suites, `36/36` tests), `npm run test:e2e -- --runInBand` (`1/1` suite, `6/6` mocked + `1` live gated), Live MySQL+SMTP E2E (`LIVE_E2E=1` `test/uc01-live-db.e2e-spec.ts`: `1/1` passed), Independent Spec Reviewer `APPROVED`.
  - Lint toàn repo được xử lý trong UC-02.
- [x] **UC-02 (`UC-02.1`–`UC-02.4`) — Quản lý thông báo** → `[PASS]` backend. Nghiệm thu nhận FCM trên Android/iOS thuộc đợt tích hợp mobile.
- [x] **UC-03 (`UC-03.1`–`UC-03.5`) — Tìm kiếm & khám phá địa điểm** -> `[PASS]` (`003-uc03-location-discovery`; contract: [uc03-location-discovery.md](file:///d:/DATN/CODE/be-datn/specs/003-uc03-location-discovery/contracts/uc03-location-discovery.md); `eslint --max-warnings=0`, `npm run build`, `npm test -- --runInBand` `15/15` suites / `77/77` tests, `npm run test:e2e -- --runInBand` `3/3` mocked suites / `20/20` tests, `LIVE_E2E=1` `test/uc03-live-db.e2e-spec.ts` `1/1` passed against temp MySQL 3306 + migrations, Independent Spec Reviewer `APPROVED`). Next client integration: `fe-datn` -> `mobile-app` UC-03.
- [x] **UC-04 (UC-04.1–UC-04.5) — Đặt phòng & thanh toán VietQR/PayOS** → `[PASS]`. [Đặc tả UC-04](../specs/004-uc04-booking-payment/spec.md)
- [x] **UC-05 (`UC-05.1`–`UC-05.3`) — Vé QR & Check-in / Check-out** -> `[PASS]` (`005-uc05-qr-checkin-checkout`; contract: [uc05-qr-checkin-checkout.md](../specs/005-uc05-qr-checkin-checkout/contracts/uc05-qr-checkin-checkout.md); `npm run build` `0`, `eslint --max-warnings=0` `0`, `npm test` `20/20` / `100/100`, `npm run test:e2e` `4/4` / `25/25`, `LIVE_E2E=1` `uc05-live-db.e2e-spec.ts` `1/1`, Independent Spec Reviewer `APPROVED`).
- [x] **UC-06 (`UC-06.1`–`UC-06.4`) — Đánh giá & Báo cáo vi phạm** -> `[PASS]` (`006-uc06-reviews-and-reports`; contract: [uc06-reviews-and-reports.md](../specs/006-uc06-reviews-and-reports/contracts/uc06-reviews-and-reports.md); `npm run build` `0`, `eslint --max-warnings=0` `0`, `npm test` `20/20` / `105/105`, `npm run test:e2e` `4/4` / `25/25`, `LIVE_E2E=1` `uc06-live-db.e2e-spec.ts` `1/1` `118 ms`).
- [x] **UC-07 (`UC-07.1`–`UC-07.7`) — Quản lý cơ sở kinh doanh (Owner)** -> `[PASS]` (`007-uc07-owner-management`; contract: [uc07-owner-management.md](../specs/007-uc07-owner-management/contracts/uc07-owner-management.md); `npm run build` `0`, `eslint --max-warnings=0` `0`, `npm test` `21/21` / `108/108`, `npm run test:e2e` `4/4` / `25/25`, `LIVE_E2E=1` `uc07-live-db.e2e-spec.ts` `1/1` `113 ms`).
- [x] **UC-08 (`UC-08.1`–`UC-08.3`) — Thống kê & Xuất báo cáo** -> `[PASS]` (`008-uc08-reports-and-dashboard`; contract: [uc08-reports-and-dashboard.md](../specs/008-uc08-reports-and-dashboard/contracts/uc08-reports-and-dashboard.md); `npm run build` `0`, `eslint --max-warnings=0` `0`, `npm test` `22/22` / `109/109`, `LIVE_E2E=1` `uc08-live-db.e2e-spec.ts` `1/1` `51 ms`).
- [x] **UC-09 (`UC-09.1`–`UC-09.4`) — Quản lý người dùng & duyệt Owner (Admin)** -> `[PASS]` (`009-uc09-admin-users-owners`; contract: [uc09-admin-users-owners.md](../specs/009-uc09-admin-users-owners/contracts/uc09-admin-users-owners.md); `npm run build` `0`, `eslint --max-warnings=0` `0`, `npm test` `23/23` / `112/112`, `LIVE_E2E=1` `uc09-live-db.e2e-spec.ts` `1/1` `85 ms`).
- [x] **UC-10 (`UC-10.1`–`UC-10.4`) — Kiểm duyệt hệ thống & Đối soát hoàn tiền (Admin)** -> `[PASS]` (`010-uc10-admin-moderation-refunds`; contract: [uc10-admin-moderation-refunds.md](../specs/010-uc10-admin-moderation-refunds/contracts/uc10-admin-moderation-refunds.md); `npm run build` `0`, `eslint --max-warnings=0` `0`, `npm test` `23/23` / `112/112`, `LIVE_E2E=1` `uc10-live-db.e2e-spec.ts` `1/1` `117 ms`) — **100% Backend (46/46 UCs) complete!**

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

## Kiểm chứng UC-04 · 2026-12-18

- ESLint toàn repo với `--max-warnings=0`, build và typecheck đều đạt trên Windows PowerShell 5.1.
- 98 unit tests trong 19 suite, 25 mocked HTTP/SSE E2E và 12 live MySQL E2E đạt. Hai suite live UC-02 và UC-03 chạy thêm 6 ca hồi quy.
- NestJS chạy HTTP/SSE thật trên MySQL local cổng 3306. Suite live xác minh migration up/down/re-up, tranh chấp giữ chỗ, 20 webhook trùng đồng thời, checkout lặp và mất phản hồi, ngăn thu tiền lần hai khi PayOS đã ghi nhận thanh toán, chính sách hoàn tiền và bộ lọc 0/1. Schema tạm đã được xóa và kiểm tra lại. PayOS và email dùng stub.
- Reviewer độc lập chốt 0 blocker. Ca hồi quy PayOS chuyển sang `PAID` trong lúc đóng link được giữ trong bộ test live.
- Production dùng `PAYOS_RETURN_URL` và `PAYOS_CANCEL_URL` do môi trường triển khai cung cấp. [Hướng dẫn kiểm chứng](../specs/004-uc04-booking-payment/quickstart.md)

```text
[ADLC] Evidence — N/A · feature 004-uc04-booking-payment · 2026-12-18
Progress   : 37/37 tasks · checklist 15/15
Tests      : 135 passed / 0 failed · unit line coverage 40.27% (changed src files: 59.19%)
UI         : N/A — no UI AC
Decisions  : Q-01, Q-02, Q-03 resolved (A); Gate 2 and Blast Radius Gate approved
Self-review: 0 blockers · Independent Spec Review: 0 blockers
Spec       : specs/004-uc04-booking-payment/spec.md (this commit)
```


## Vá bảo mật và thanh toán · 2026-12-22

Nhánh `fix/auth-payment-hardening`, migration `1797897600000-auth-payment-hardening`.

- **OTP**. Mỗi mã nhận tối đa 5 lần thử, kể cả khi đoán song song. Mỗi email và mục đích nhận tối đa 5 mã trong một giờ, sau đó trả `429`.
- **Phiên đăng nhập**. Đổi hoặc đặt lại mật khẩu thu hồi mọi access token, refresh token và luồng SSE cũ, gồm cả phiên hiện tại.
- **Đối soát PayOS**. Tiền đến muộn hoặc sai số tiền được lưu kèm `paymentId`, `amount` và báo cho mọi admin đang hoạt động. Trạng thái đơn giữ nguyên.
- **Hoàn tiền**. Khóa dòng khi xử lý, lưu `adminNote`, `processedBy`, `processedAt`.
- **Live test**. Suite UC-04 và UC-02 không chạy được từ khi thêm migration UC-05, nay đã sửa và đạt.
- **Giới hạn theo IP**. `@nestjs/throttler`: 10 lượt/phút cho mỗi route đăng nhập, đăng ký, OTP và mật khẩu; 300 lượt/phút cho các route khác; bỏ qua webhook PayOS. Bộ đếm nằm trong RAM, chỉ đúng khi chạy một instance. App chỉ tin `X-Forwarded-For` từ proxy cùng máy; khi proxy nằm ở máy khác phải sửa `trust proxy` trong `src/main.ts`.
- **Còn lại**. Chưa có API đối soát hoặc luồng hoàn tiền cho khoản tiền treo.

## Khớp SRS và chi trả phí hủy · 2026-12-22

Nhánh `011-srs-alignment`, migration `1797984000000-srs-alignment-owner-payout`. [Đặc tả](../specs/011-srs-alignment/spec.md) · [Contract](../specs/011-srs-alignment/contracts/srs-alignment-api.md)

- **Nhận và trả phòng**. Nhận phòng từ 00:00 ngày đến cho tới hết giờ thuê. Khách nhận thông báo khi nhận và trả phòng.
- **Từ chối hoàn tiền**. Bắt buộc có lý do, payment về `PAID`, khách nhận lý do và Zalo trong ứng dụng, email và push. Điền `SUPPORT_ZALO` khi triển khai.
- **Doanh thu**. Chủ cơ sở: tổng tiền trừ cọc khi trả phòng, cộng nửa phí hủy. Nền tảng: cọc đã nhận trừ tiền đã hoàn, trừ phần của Chủ cơ sở. Kỳ mặc định là tháng hiện tại.
- **Địa điểm**. Sửa được địa chỉ. Số phòng tối thiểu tính theo số phòng bị giữ cùng lúc.
- **Chi trả phí hủy**. `claim` chốt bản sao tài khoản trước khi chuyển tiền, nên Chủ cơ sở đổi tài khoản giữa chừng không làm sai nơi nhận. `release` cần xác nhận tiền chưa chuyển.

```text
[ADLC] Evidence — N/A · feature 011-srs-alignment · 2026-12-22
Progress   : 41/41 tasks · checklist payout.md còn 19 mục chờ người duyệt đánh dấu
Tests      : 158 unit + 35 mocked E2E + 43 live MySQL E2E passed / 0 failed · PayOS, email, FCM dùng stub
UI         : N/A — no UI AC
Decisions  : Gate 2 approved; A-06..A-14 assumed
Self-review: 0 blockers · Independent review: 0 blockers, 4 minor (3 sửa, 1 chuyển cho web); bản sửa chưa được review lại
Spec       : specs/011-srs-alignment/spec.md
```

### Vận hành chi trả

1. Bấm `claim`, chuyển đúng số tiền tới tài khoản trả về, rồi `confirm` với mã giao dịch của ngân hàng.
2. Mất mạng sau khi chuyển: gọi lại `claim` để xem đúng tài khoản cũ, rồi `confirm`. Không `release` khi chưa chắc tiền chưa đi.
3. Gõ nhầm mã giao dịch sau khi `confirm`: sửa cột `transferReference` trong cơ sở dữ liệu.

- Log lỗi truy vấn chỉ còn câu SQL với dấu `?`, không có giá trị tham số.
- `migration:revert` xóa bảng chi trả cùng lịch sử đã chuyển tiền. Xuất dữ liệu trước khi chạy trên production.

### Việc cho các repo khác

- **CMS**: màn chi trả, màn tài khoản nhận tiền, bộ lọc kỳ cho doanh thu, nhãn "Tổng doanh thu" đổi thành theo kỳ, đọc `adminNote` thay cho `rejectReason`.
- **Web và mobile**: nhãn "Đã từ chối hoàn tiền", lý do, Zalo và các loại thông báo mới.
- **Web**: `PaymentCheckoutResult/index.tsx` phải kiểm tra đơn đã hủy trước khi kiểm tra `paymentStatus = PAID`. Nếu không, đơn hủy có hoàn tiền bị từ chối sẽ hiện là đã xác nhận.
- **Quyển đồ án**: bổ sung luồng chi trả phí hủy và công thức doanh thu mới.

### Còn lại

- Khách không đến mà không hủy: cọc nằm ở nền tảng, Chủ cơ sở không được chia.

## Review backend vòng 2 · 2026-12-22

Nhánh `fix/backend-review-round-2`, migration `1798070400000-unique-user-email`. Test hồi quy: `test/backend-review-live-db.e2e-spec.ts`.

- **Điểm đánh giá**. Khóa địa điểm khi tính lại, nên nhiều đánh giá cùng lúc không làm sai điểm.
- **Upload**. File quá cỡ bị từ chối ngay khi đang nhận, mã 413.
- **Chủ cơ sở bị khóa**. Địa điểm ẩn khỏi tìm kiếm và không nhận đơn mới, mở khóa thì hiện lại. Đơn đã đặt giữ nguyên, admin tự xử lý.
- **Email**. Duy nhất ở tầng cơ sở dữ liệu. Migration dừng và nêu id tài khoản nếu đã có email trùng.
- **Ảnh**. Backend tự đánh số từ 1, danh sách luôn lấy ảnh đầu tiên.
- **Đăng xuất**. `POST /auth/logout` nhận thêm `deviceToken` để ngừng push tới máy đó.
- **Danh sách**. `limit` tối đa 100: `/locations` tự cắt về 100, các danh sách khác trả 400. `GET /notifications/me` trả 100 thông báo mới nhất, xem tiếp bằng `page`.
- **Dữ liệu địa điểm**. Giá trị `null`, tràn số, giá âm hoặc xóa hết ảnh trả 400.

### Việc cho mobile

- Gửi `deviceToken` khi gọi `/auth/logout`. Chưa sửa thì người dùng cũ vẫn nhận push trên máy đó.

### Việc cho web và mobile

- Bản đồ web xin mọi kết quả trong một lần (`useLocationMapLocations.ts`), nên từ nay hiện tối đa 100 điểm. Muốn đủ thì tải theo trang.
- Danh sách thông báo cần nút xem thêm. Thông báo chưa đọc nằm ngoài 100 mục mới nhất vẫn được đếm nhưng chưa mở được trên giao diện.
- Kiểm chứng: 160 unit, 35 mocked E2E, 54 live MySQL E2E. PayOS, email, FCM dùng stub. Review độc lập: 0 blocker, 2 major và 4 minor. Đã sửa ở backend, trừ phần giao diện nêu trên; bản sửa sau review chưa được review lại.

## Chuyển tiền tự động sau khi duyệt · 2026-12-22

Nhánh `012-auto-refund-payout`, migration `1798156800000-bank-transfer`. Spec và API: [specs/012-auto-refund-payout](../specs/012-auto-refund-payout/), hợp đồng ở `contracts/auto-transfer-api.md`.

- Quản trị viên duyệt từng khoản hoặc toàn bộ, máy chủ chuyển tiền qua kênh chi payOS. Áp dụng cho hoàn cọc và phần phí hủy của Chủ cơ sở.
- Mỗi khoản chỉ có một lệnh chi còn hiệu lực. Mất phản hồi thì tra lại lệnh cũ, không tự coi là thất bại.
- Lệnh không rõ kết quả quá 24 giờ: Quản trị viên nhận cảnh báo, đối chiếu trên payOS rồi kết luận.
- Chuyển tay cho khách phải bấm nhận trước (`manual-claim`) và nhập mã giao dịch.
- Sai tài khoản: chỉ khách sửa được, sau khi Quản trị viên yêu cầu.
- Đã sửa 5 mã ngân hàng sai trong danh sách VietQR.

### Trước khi bật

1. Ghi nhận xong các khoản hoàn đã chuyển tay từ trước. Nếu không, duyệt toàn bộ sẽ trả lần nữa.
2. Phát hành CMS cùng lúc: `PATCH /admin/refunds/:id` với `COMPLETED` nay cần `manual-claim` và `transferReference`.
3. Chạy migration, kiểm tra tài khoản Chủ cơ sở lưu bằng 5 mã ngân hàng cũ.
4. Điền ba khóa `PAYOS_PAYOUT_*`, khai báo IP nếu payOS yêu cầu, nạp tiền vào tài khoản chi.
5. Chạy `scripts/check-payout-lookup.ts`, rồi chuyển thử một khoản nhỏ.

### Việc cho các repo khác

- **CMS**: số dư, duyệt một, xem trước và duyệt toàn bộ, nhận chuyển tay, yêu cầu khách sửa tài khoản, lịch sử lệnh, kết luận lệnh treo.
- **Web và mobile**: chọn ngân hàng từ `GET /banks` khi hủy đơn, gửi `bankBin`; màn sửa tài khoản khi `refundStatus = NEEDS_BANK_INFO`; nhãn "đang xử lý hoàn tiền" cho `PROCESSING`.

### Kiểm chứng

- 282 unit, 35 mocked E2E, 72 live E2E trên MySQL 8 local; build, lint, typecheck 0 lỗi. payOS, email, FCM dùng stub.
- `uc08` có ca đo thời gian: chạy song song nhiều bộ live test có thể quá 5 giây, chạy riêng thì đạt.
- Review độc lập: 0 blocker, 1 major, 13 minor (một lỗi trùng). Đã sửa hoặc ghi rõ trong tài liệu; bản sửa chưa được review lại.
- Chưa kiểm: payOS thật và TiDB.

## Đóng đơn đúng cách · 2026-12-22

Nhánh `013-booking-closure`, migration `1798329600000-booking-closure`. Spec và API: [specs/013-booking-closure](../specs/013-booking-closure/), hợp đồng ở `contracts/booking-closure-api.md`.

- Quản trị viên hủy đơn của khách kèm lý do: hoàn 100% cọc, Chủ cơ sở không được chia. Khách tự khai tài khoản nhận tiền.
- Khóa địa điểm: xem trước số đơn sắp tới, rồi chọn giữ hoặc hủy hết và hoàn 100%. Tối đa 200 đơn mỗi lần, bấm lại để hủy tiếp.
- Khách không đến: Chủ cơ sở báo trong 24 giờ sau giờ trả phòng, khách có 24 giờ để báo đã đến, Quản trị viên phân xử. Phần chia 50/50 chỉ tạo khi đã chốt và phải duyệt riêng từng khoản.
- Không ai báo: đơn tự đóng, không chia tiền. Đã nhận phòng mà không bấm trả phòng: tự hoàn tất sau 24 giờ.

### Trước khi phát hành

1. Sao lưu cơ sở dữ liệu, dừng máy chủ, chạy migration, rồi khởi động bản mới. Khởi động trước khi có cột mới thì mọi truy vấn đơn đều lỗi.
2. Phút đầu tiên, mọi đơn cũ quá hạn được đóng và khách nhận thông báo. Kiểm tra số lượng trước.
3. Phát hành nút "Tôi đã đến" trên web khách và mobile trước nút báo khách không đến trên CMS.

### Việc cho các repo khác

- **CMS**: màn đơn của Quản trị viên (tìm, hủy, phân xử, số tranh chấp), xem trước khi khóa địa điểm, nguồn và tần suất ở danh sách khoản chi, nút báo khách không đến cho Chủ cơ sở.
- **Web và mobile**: trạng thái 6, nút "Tôi đã đến" với hạn `guestDeadline`, nhãn và lý do khi `cancelledByAdmin`, màn khai tài khoản khi `refundStatus = NEEDS_BANK_INFO`.

### Kiểm chứng

- 344 unit, 35 mocked E2E, 94 live E2E trên MySQL 8 local; build, lint, typecheck 0 lỗi. payOS, email, FCM dùng stub.
- Review độc lập: 0 blocker, 1 medium, 7 low. Đã sửa, trừ một giới hạn: 200 đơn đầu của một địa điểm đều hủy lỗi thì các đơn sau không được xử lý.
- Chưa kiểm: TiDB, payOS thật, và số đơn cũ sẽ bị đóng ở lượt đầu.

## Review backend vòng 5 · 2026-12-23

Nhánh `fix/backend-review-round-5`, không có migration.

- **Email xác nhận**. Ghi riêng tổng tiền phòng, tiền cọc đã trả và phần còn lại trả tại cơ sở.
- **Khóa tài khoản**. Khóa hoặc ngừng hoạt động sẽ hủy mọi phiên; mở khóa xong phải đăng nhập lại.
- **Tải tệp trực tiếp**. 10 tệp mỗi phút cho mỗi IP và route. Ảnh JPEG, PNG, WebP; video MP4, WebM, QuickTime. Định dạng khác trả 400.
- **Danh mục**. Mã loại địa điểm tối đa 15 ký tự, trường `null` trả 400. Thêm cùng lúc không tạo bản trùng.
- **Tìm kiếm**. `%`, `_` không còn là ký tự đại diện. Từ khóa chỉ có ký hiệu không trả về mọi địa điểm.
- **Khác**. Lịch Chủ cơ sở mặc định theo tháng ở Việt Nam, luồng trạng thái thanh toán đóng khi phiên hết hạn, danh sách có thứ tự cố định.

### Còn lại

- Tải qua chữ ký Cloudinary (web, CMS và mobile đang dùng) chưa bị ràng buộc định dạng ở phía Cloudinary. Muốn chặn phải ký thêm `allowed_formats` và sửa cả ba ứng dụng cùng lúc.
- Ảnh giấy tờ của Chủ cơ sở là đường link công khai do người đăng ký tự dán.
- **CMS**: ô nhập mã loại địa điểm nên giới hạn 15 ký tự.

## Review backend vòng 6 (MySQL local + ngrok) · 2026-12-23

Nhánh `fix/backend-review-round-6`, có 1 migration.

- **Email**. Từ chối email có dấu; chỉ nhận tài khoản có email khớp từng ký tự. MySQL coi `á` bằng `a`, nên trước đây người lạ đổi được mật khẩu của người khác qua "Quên mật khẩu".
- **Giờ**. Mọi kết nối dùng múi giờ UTC. Trước đây ngày do MySQL tự ghi bị lệch 7 tiếng trên máy chạy giờ Việt Nam.
- **Luồng SSE**. Gửi sự kiện `ping` mỗi 2 phút, vì ngrok ngắt kết nối im lặng quá 5 phút.
- **CORS**. Trình duyệt nhớ kết quả hỏi quyền, giảm số request qua ngrok.

### Trước khi chạy bản này

1. Dừng backend và sao lưu cơ sở dữ liệu.
2. Chạy `npm run migration:run` (migration `StoreTimesInUtc`), rồi mới khởi động backend.
3. Migration cộng bù giờ cho dữ liệu backend đã ghi vào máy chủ này. Nếu dữ liệu được nhập từ TiDB thì các dòng đó vốn đã đúng, **không** chạy migration khi chưa kiểm tra. Câu dưới chỉ đọc: `phut = 430` là đơn bị lệch giờ, `phut = 10` là đơn đã đúng. Có cả hai loại thì đừng chạy.

   ```sql
   SELECT TIMESTAMPDIFF(MINUTE, CONVERT_TZ(createdAt, @@session.time_zone, '+00:00'), holdExpiresAt) AS phut,
          COUNT(*) AS so_don
   FROM tb_booking WHERE holdExpiresAt IS NOT NULL GROUP BY phut;
   ```


### Còn lại

- **Web và CMS**: `EventSource` không gửi được header `ngrok-skip-browser-warning`, nên thông báo trực tiếp có thể bị trang cảnh báo của ngrok miễn phí chặn.
- Tài khoản cũ có email chứa dấu (nếu có) sẽ không đăng nhập được: `SELECT id FROM tb_user_default WHERE email <> CONVERT(email USING ascii)`.
- Chưa thử qua ngrok thật.

## Review backend vòng 7 (tiền cọc khi mất webhook) · 2026-12-23

Nhánh `fix/backend-review-round-7`, không có migration.

- **Mất webhook**. Trước khi hủy đơn hết hạn, hệ thống đóng link payOS và xử lý các khoản đã nhận. Trả đủ thì đơn được xác nhận. payOS không trả lời thì vẫn nhả phòng đúng hạn; tiền phát hiện sau đó được hoàn.
- **Tiền đến khi đơn đã đóng**. Tự tạo yêu cầu hoàn 100%, báo khách nhập tài khoản, rồi admin duyệt như thường. Sai số tiền, hoặc đơn đã được trả bằng lần thanh toán khác, thì chỉ báo admin.
- **Hỏi payOS**. Link đã trả của đơn đã đóng được đánh dấu xong. Link quá 30 ngày không hỏi nữa.
- **Email xác nhận**. Đơn theo giờ có giờ nhận và trả; tên thương hiệu là StayHub.

### Lưu ý khi chạy bản này

- Lần chạy đầu, link đã trả trong 30 ngày qua mà chưa từng có webhook sẽ sinh yêu cầu hoàn tiền. Nếu admin đã chuyển tay cho khách nào trong số đó thì nhận chuyển tay yêu cầu đó và nhập mã giao dịch cũ, đừng duyệt chuyển lần nữa. Các yêu cầu này không từ chối được.
- Khách trả cọc làm nhiều lần chuyển thì đơn không tự xác nhận, chỉ báo admin.
- Giao dịch từ link và từ webhook được coi là một nếu cùng mã đơn và cùng thời điểm. Chưa kiểm chứng điều này với payOS thật.

## Review backend vòng 8 (giá đêm, tài khoản chưa xác thực) · 2026-12-23

Nhánh `fix/backend-review-round-8`, không có migration.

- **Cơ sở chỉ thuê theo giờ**. Có giá giờ mà không có giá đêm thì không đặt theo đêm được. Trước đây cả đêm chỉ tính bằng giá một giờ.
- **Đăng ký chủ cơ sở**. Email mới đăng ký dở, chưa xác thực, dùng tiếp được khi nhập đúng mã OTP; mật khẩu và thông tin cũ bị thay.
- **Đặt lại mật khẩu**. Nhập đúng mã gửi tới email thì email được coi là đã xác thực, đăng nhập được ngay.
- **Lịch chủ cơ sở**. Chỉ gửi một ngày thì kỳ xem kéo tới đầu hoặc cuối tháng của ngày đó.

### Lưu ý và việc còn lại

- Cơ sở cũ có giá giờ nhưng thiếu giá đêm sẽ ngừng nhận đặt theo đêm. Xem danh sách: `SELECT id, name, price, priceUnit, hourlyPrice FROM tb_location WHERE hourlyPrice > 0 AND nightlyPrice IS NULL AND deletedAt IS NULL`. Cơ sở nào có cho thuê đêm thì điền giá đêm trong CMS.
- **CMS**: form sửa cơ sở chỉ theo giờ tự chọn "cả hai" và điền giá giờ vào ô giá đêm; bấm lưu là ghi giá sai. Trang lịch chỉ tải tháng hiện tại.
- **Web**: cần ẩn hình thức theo đêm với cơ sở chỉ theo giờ.

## Review backend vòng 9 (mật khẩu, ngày, dữ liệu demo) · 2026-12-23

Nhánh `fix/backend-review-round-9` và `fix/check-in-code-and-seed-ratings`, không có migration.

- **Mật khẩu**. Đổi và đặt lại mật khẩu giữ nguyên khoảng trắng ở đầu và cuối, giống đăng ký và đăng nhập. Trước đây mật khẩu bị lưu khác với chữ người dùng gõ nên không đăng nhập được.
- **Ngày**. Danh sách đơn, lịch chủ cơ sở và báo cáo chỉ nhận ngày có thật dạng `YYYY-MM-DD`, sai thì trả 400. Trước đây `2026-02-30` gây lỗi 500, còn ngày kèm giờ làm thiếu đơn.
- **Hồ sơ cá nhân**. `fullName` và `phoneNumber` là `null` thì trả 400 thay vì 500.
- **Check-in**. Gửi cả QR và mã đơn thì không phân biệt chữ hoa, chữ thường.
- **Dữ liệu demo**. Mỗi lần chạy script demo thì tính lại điểm sao của mọi cơ sở. Cơ sở chỉ thuê theo giờ không có đơn demo theo đêm.
- **Seed gốc**. Không ghi sẵn điểm sao nữa; chạy lại cũng không ghi đè điểm thật.

### Lưu ý và việc còn lại

- Dữ liệu demo đang có vẫn lệch điểm sao cho tới khi chạy lại `src/seed/demo.ts`.
- Người đã đổi mật khẩu có khoảng trắng ở đầu hoặc cuối trước bản này thì đăng nhập bằng mật khẩu bỏ khoảng trắng đó.

## Bổ sung backend cho giao diện hiện tại · 2026-12-23

Nhánh `014-cms-ui-gaps`, migration `1798502400000-catalog-status`. Spec và API: [specs/014-cms-ui-gaps](../specs/014-cms-ui-gaps/), hợp đồng ở `contracts/ui-gaps-api.md`.

- **Tiện ích**. `PATCH` và `DELETE /services/:id`, thêm `icon` và `isActive`. Trùng tên trả 409, kể cả khi tạo. Tiện ích đang được dùng thì không xóa được, chỉ tắt được.
- **Loại hình**. Có `isActive`. Mục đã tắt vẫn nằm trong danh sách, nhưng địa điểm mới không chọn được.
- **Tiện ích đã tắt**. Ẩn khỏi chi tiết địa điểm và bộ lọc. Bật lại thì hiện như cũ, kể cả khi chủ cơ sở đã sửa địa điểm.
- **Hoàn tiền**. `GET /admin/refunds` có `search`, `sortBy`, `sortOrder`; trả thêm `locationName`, `cancelledAt`, `checkInAt`.
- **Địa điểm**. `GET /admin/locations` và `GET /owner/location` lọc theo `status=active|hidden|locked`. Danh sách của Quản trị viên có thêm giá, ngày tạo, tỉnh, quận.
- **Người dùng**. `GET /admin/users` có `sortOrder` theo ngày tham gia.
- **Đánh giá**. Danh sách, chi tiết và địa điểm liên quan có `reviewCount`.

### Trước khi phát hành

Dừng máy chủ, sao lưu cơ sở dữ liệu, chạy migration rồi mới khởi động bản mới. Khởi động trước khi có cột mới thì các truy vấn tiện ích và loại hình đều lỗi.

### Việc cho các repo khác

- **CMS**: nối màn danh mục, hoàn tiền và người dùng với các tham số mới; bỏ bộ lọc "Chờ duyệt" (gửi lên sẽ bị 400) và nút tạo tiện ích của Chủ cơ sở.
- **CMS, web, mobile**: ẩn mục có `isActive = false` khỏi các ô chọn. Web và mobile hiện `reviewCount`.

### Kiểm chứng

- 388 unit, 42 mocked E2E, 136 live E2E trên MySQL 8 local, đều dùng schema tạm; build, lint, typecheck 0 lỗi. payOS, email, FCM dùng stub.
- Review độc lập: 0 blocker, 5 góp ý. Đã sửa hết; bản sửa chưa được review lại.
- Chưa kiểm: TiDB.

## Hỏi đáp công khai và thông tin liên hệ · 2026-12-23

Nhánh `015-host-qa`, migration `1798588800000-location-question`. Spec và API: [specs/015-host-qa](../specs/015-host-qa/), hợp đồng ở `contracts/host-qa-api.md`.

- **Khách hỏi**. `POST /location-questions`; câu đã trả lời hiện công khai ở `GET /location-questions/location/:id`. Mỗi khách có tối đa 3 câu chờ trả lời ở một địa điểm.
- **Chủ cơ sở trả lời**. `GET /owner/questions`, `PATCH /owner/questions/:id/answer`. Người hỏi nhận thông báo một lần.
- **Quản trị viên**. `GET /admin/location-questions`, `PATCH /admin/location-questions/:id/visibility`.
- **Lọc nội dung**. Câu hỏi và câu trả lời có số điện thoại, email hoặc liên kết bị từ chối. Số viết bằng chữ không bị bắt; Quản trị viên ẩn thủ công.
- **Thông tin liên hệ**. Trang địa điểm không còn số của chủ cơ sở. Vé có `owner` và `contactOpensAt`. Hai bên thấy số của nhau khi đơn đã cọc và còn dưới 72 giờ tới giờ nhận phòng, hoặc đang lưu trú.
- **Chủ cơ sở tìm kiếm**. Không tìm đơn và khách bằng email hoặc số điện thoại được nữa.

### Trước khi phát hành

1. Chạy migration trước khi khởi động bản mới.
2. Phát hành web và mobile sát với backend. Từ lúc backend lên, nút gọi ở trang địa điểm biến mất; khách chỉ thấy số ở vé sau khi hai app được cập nhật.

### Việc cho các repo khác

- **CMS**: màn hỏi đáp của Chủ cơ sở (kèm số câu chưa trả lời) và của Quản trị viên. Email và số của khách có thể là `null`; hiện `contactOpensAt` thay vào đó. Sửa gợi ý ở ô tìm kiếm.
- **Web và mobile**: mục hỏi đáp ở trang địa điểm; số của chủ cơ sở và thời điểm mở ở vé.

### Kiểm chứng

- 456 unit, 42 mocked E2E, 160 live E2E trên MySQL 8 local, đều dùng schema tạm; build, lint, typecheck 0 lỗi. payOS, email, FCM dùng stub.
- Review độc lập: 1 blocker (bộ lọc bỏ sót số viết như `+84 912.345.678`), 4 góp ý. Đã sửa hết; bản sửa chưa được review lại.
- Chưa kiểm: TiDB.

## Nội dung thông báo đẩy và đích điều hướng · 2026-12-23

Nhánh `016-push-content-target`, migration `1798675200000-notification-target`. Spec: [specs/016-push-content-target](../specs/016-push-content-target/), hợp đồng ở `contracts/notification-target.md`.

- **Nội dung đẩy**. Tiêu đề và nội dung thật, tối đa 500 ký tự. `OWNER_PAYOUT`, `BANK_ACCOUNT_CHANGED` không còn được đẩy từ 019.
- **Đích**. Thông báo có thêm `bookingCode`, `locationId` (có thể `null`) ở danh sách, SSE, phản hồi đánh dấu đã đọc và dữ liệu FCM. `bookingCode` chỉ có ở thông báo của khách.

### Trước khi phát hành

Chạy migration trước khi khởi động bản mới. Thiếu hai cột thì đọc thông báo, đặt phòng và thanh toán đều lỗi.

### Việc cho các repo khác

- **NEXT -> `mobile-app`**: mở đúng vé, đơn hoặc địa điểm khi chạm; icon thông báo.
- **CMS, web**: không cần sửa.

### Kiểm chứng

- 469 unit, 42 mocked E2E, 176 live E2E trên MySQL 8 local với schema tạm; build, lint 0 lỗi. payOS, email, FCM dùng stub.
- Review độc lập: 0 blocker, 2 góp ý về test. Đã sửa, trừ một phần: đích của thông báo check-in và câu hỏi được trả lời chỉ có test live kiểm tra, `npm test` không bắt được.
- Chưa kiểm: FCM thật trên máy Android (làm cùng `mobile-app`), TiDB.

## Tài khoản mới và lọc theo loại hình, khu vực cho Admin · 2026-12-23

Nhánh `017-admin-report-filters`, không có migration. Spec: [specs/017-admin-report-filters](../specs/017-admin-report-filters/), hợp đồng ở `contracts/admin-report-filters-api.md`.

- **Bộ lọc**. Tổng quan, báo cáo và CSV của Admin nhận thêm `locationTypeId`, `province`. Tổng quan nay áp dụng cả `locationId`. Địa điểm đã xóa vẫn tính vào tiền và số đơn.
- **Tài khoản mới**. Tổng quan có thêm `newUsers`, `newOwners` theo kỳ, không theo bộ lọc. Một người có thể nằm ở cả hai số.
- **Danh sách tỉnh**. `GET /admin/reports/provinces`. "ha noi" và "Hà Nội" là một, "Đà Nẵng" và "Da Nang" vẫn là hai.

### Việc cho các repo khác

- **CMS**: đã thêm bộ lọc và hai số tài khoản mới vào màn thống kê Admin (UC-08.2).
- **Web, mobile**: không cần sửa.

### Kiểm chứng

- 475 unit, 42 mocked E2E, live E2E `uc08`, `uc13`, `uc15` 56/56 trên MySQL 8 local với schema tạm; build, lint 0 lỗi. Các suite live khác không chạy lại.
- Review độc lập: 0 blocker, 1 góp ý (tên tỉnh hiện ra có thể là bản gõ thiếu dấu) và vài lỗ hổng test. Đã sửa hết; bản sửa chưa được review lại.
- Chưa kiểm: TiDB.

## Yêu cầu mở khóa và sửa địa điểm đang bị khóa · 2026-12-23

Nhánh `018-location-unlock-request`, migration `1798761600000-location-unlock-request`. Spec: [specs/018-location-unlock-request](../specs/018-location-unlock-request/), hợp đồng ở `contracts/location-unlock-api.md`.

- **Chi tiết quản lý**. `GET /owner/location/:id`, `GET /admin/locations/:id` trả cả địa điểm đang ẩn hoặc bị khóa, kèm lý do khóa và yêu cầu mới nhất. Có `serviceId`, dịch vụ đang tắt và đủ địa chỉ để sửa rồi lưu lại mà không mất dữ liệu.
- **Yêu cầu mở khóa**. Chủ cơ sở gửi lời nhắn, mỗi địa điểm một yêu cầu đang chờ. Quản trị viên từ chối kèm lý do, hoặc mở khóa bằng API đang có; mở khóa tự chấp nhận yêu cầu. Mở khóa xong địa điểm vẫn ẩn cho tới khi chủ cơ sở bật lại.
- **Ảnh và video**. Khi gửi `media`: ít nhất 1 ảnh, tối đa 1 video. Ảnh bìa không bao giờ là video.

### Trước khi phát hành

Chạy migration trước khi khởi động bản mới. Thiếu hai cột của `tb_location` thì đọc địa điểm và đặt phòng đều lỗi.

### Việc cho các repo khác

- **NEXT -> `cms-datn`**: hiện lý do khóa, gửi yêu cầu mở khóa, hàng đợi của Quản trị viên, sửa địa điểm đang ẩn hoặc bị khóa, chọn video.
- **Web, mobile**: không cần sửa.

### Kiểm chứng

- 478 unit, 42 mocked E2E, live E2E trên MySQL 8 local với schema tạm: 19 ca mới và mọi suite khác đều đạt, trừ `uc01-live-db` không chạy vì cần server đang bật trên schema chính. Build, lint 0 lỗi. payOS, email, FCM dùng stub.
- Review độc lập: 0 blocker, 5 góp ý. Đã sửa hết; bản sửa chưa được review lại.
- Chưa kiểm: TiDB, tải video thật lên Cloudinary, đẩy FCM thật.

## Tách thông báo quản lý khỏi app và web · 2026-12-24

Nhánh `019-notification-audience`, migration `1798848000000-notification-audience`. Spec: [specs/019-notification-audience](../specs/019-notification-audience/), hợp đồng ở `contracts/notification-audience.md`.

- **Phía của thông báo**. Cột `tb_notification.audience`: `client` (app, web), `cms`, hoặc `null` (cả hai, hiện chỉ có thông báo trạng thái tài khoản). Nơi ghi bắt buộc nêu phía, quên thì không build được.
- **Lọc theo token**. Danh sách, số chưa đọc và SSE chỉ có thông báo của phía đang đăng nhập và thông báo chung. Đánh dấu đã đọc thông báo của phía kia trả 404.
- **Push**. Không đẩy thông báo phía CMS. Email báo đổi tài khoản ngân hàng vẫn gửi.
- **Thông báo cũ**. Migration xếp phía theo loại, `eventKey` và đơn liên quan. Dòng không đủ căn cứ giữ `null`, hiện ở cả hai phía.

### Trước khi phát hành

Chạy migration trước khi khởi động bản mới. Thiếu cột thì đọc thông báo, đặt phòng và thanh toán đều lỗi.

### Việc cho các repo khác

- **CMS, web, mobile**: không cần sửa để ẩn thông báo.
- **NEXT -> `cms-datn`**, rồi `fe-datn`, `mobile-app`: bấm vào thông báo mở đúng màn ở những loại còn thiếu.

### Kiểm chứng

- 478 unit, 43 mocked E2E, mọi bộ live E2E trên MySQL 8 local với schema tạm đều đạt, gồm `uc01-live-db` trên server tạm. Build, lint 0 lỗi. payOS, email, FCM dùng stub.
- Review độc lập: 0 blocker, 1 góp ý về độ phủ test, đã sửa.
- Chưa kiểm: TiDB, đẩy FCM thật.

## Đánh dấu tất cả thông báo là đã đọc · 2026-12-24

Nhánh `020-mark-all-read`, không có migration. Spec: [specs/020-mark-all-read](../specs/020-mark-all-read/), hợp đồng ở `contracts/mark-all-read.md`.

- **API mới**. `PATCH /notifications/read-all` trả `{ "updated": n }`. Gồm cả thông báo chưa tải về. Chỉ áp dụng cho phía trong token và thông báo chung, nên đọc hết ở web không làm mất dấu chưa đọc ở CMS.

### Việc cho các repo khác

Phát hành backend trước.

- Nút "Đánh dấu tất cả là đã đọc" đã xong: `cms-datn` spec 010, `fe-datn` spec 008, `mobile-app` spec 009.

### Kiểm chứng

- 480 unit, 44 mocked E2E, live E2E `uc20`, `uc19`, `uc02-notifications-live` trên MySQL 8 local với schema tạm đều đạt. Build, lint 0 lỗi.
- Review độc lập: 0 blocker, 2 góp ý; ghi chú điều kiện của TypeORM vào `research.md`.
- Chưa kiểm: TiDB.

## Gỡ vai trò Chủ cơ sở · 2026-12-24

Nhánh `021-revoke-owner-role`, không có migration. Spec: [specs/021-revoke-owner-role](../specs/021-revoke-owner-role/), hợp đồng ở `contracts/owner-revocation-api.md`.

- **Xem trước**. `GET /admin/owners/:userId/revocation` trả số đơn chưa kết thúc, các khoản chi trả còn lại và số địa điểm sẽ bị ẩn.
- **Gỡ**. `POST /admin/owners/:userId/revoke` với `{ reason }`. Tài khoản về Khách hàng, hồ sơ thành `REVOKED`, mọi địa điểm bị ẩn, yêu cầu mở khóa đang chờ được đóng, mọi phiên bị thu hồi, người đó nhận một thông báo kèm lý do.
- **Chặn**. Còn đơn chưa kết thúc, khoản đang chuyển, hoặc khoản chưa trả mà đã có tài khoản nhận tiền thì trả 409 kèm `blockers`. Khoản chưa trả của người chưa khai báo tài khoản không chặn và được giữ nguyên.
- **Địa điểm**. Địa điểm của người không còn là Chủ cơ sở không hiển thị và không nhận đơn. Tạo hoặc sửa địa điểm, xin mở khóa và khai báo tài khoản nhận tiền đều kiểm tra lại vai trò trong transaction.
- **Đăng ký lại**. Gửi hồ sơ mới như lần đầu; được duyệt thì tự bật lại địa điểm cũ, trừ địa điểm bị khóa.

### Việc cho các repo khác

- **NEXT -> `cms-datn`**: nút gỡ vai trò ở trang Chủ cơ sở, có bản xem trước và ô lý do; hiện `blockers` khi 409.
- **Web, mobile**: không cần sửa.
- **SRS**: bổ sung UC-09.5.

### Kiểm chứng

- 479 unit, mocked E2E và mọi bộ live E2E trên MySQL 8 local với schema tạm đều đạt, gồm `uc01-live-db` trên server tạm. Build, lint 0 lỗi. payOS, email, FCM dùng stub.
- Review độc lập: 0 blocker, 4 góp ý, đã sửa. Riêng ca hủy đơn cùng lúc với gỡ chỉ chạy lặp, chưa ép được hai bên chồng nhau.
- Chưa kiểm: TiDB, đẩy FCM thật.

## Danh mục lỗi chung · 2026-12-24

Nhánh `022-error-catalog`, không có migration, không thêm gói. Spec: [specs/022-error-catalog](../specs/022-error-catalog/), hợp đồng ở `contracts/error-response.md`.

- **Danh mục**. `src/common/errors/error-catalog.ts` giữ 227 mã, mỗi mã một trạng thái và một câu tiếng Việt. Code chỉ báo lỗi qua `appError('MÃ')`; lint chặn `new …Exception` trong `src/`.
- **Phản hồi**. Thêm `code`. `statusCode`, `error`, `message` và dữ liệu kèm giữ như cũ nên app đã phát hành không cần sửa.
- **Lỗi nhập liệu**. `message` vẫn là danh sách; thêm `errors: [{ field, message }]`.
- **Lỗi không qua danh mục** (đường dẫn sai, JSON hỏng, lỗi truy vấn, lỗi lạ): `AppExceptionFilter` gán mã theo trạng thái. Câu gốc của payOS, Cloudinary, cấu hình và truy vấn chỉ có trong nhật ký, đã che tham số SQL.

### Việc cho các repo khác

- **NEXT -> `cms-datn`**, rồi `fe-datn`, `mobile-app`: rẽ nhánh theo `code`, hiện `errors` cạnh từng ô nhập, bỏ câu tiếng Anh do ứng dụng tự viết.

### Kiểm chứng

- Mọi bộ live E2E trên MySQL 8 local với schema tạm đều đạt, gồm `uc01-live-db` qua server thật. Build, lint 0 lỗi. payOS, email, FCM dùng stub.
- Không trạng thái HTTP nào đổi: so từng lệnh báo lỗi trước và sau (290 thành 292; ba câu ghép được tách mã, thêm một lỗi chung cho SSE).
- Chưa kiểm: lỗi thật từ payOS và Cloudinary.
- 768 unit, 52 mocked E2E, 210 live E2E đạt. Hai ca lùi migration (`backend-review`, `uc13`) có thể vượt giới hạn 5 giây khi máy đang tải; chạy riêng thì đạt.
- Review độc lập: 2 blocker về nhật ký (tham số SQL, lỗi thanh toán bị nuốt) và 1 điểm ở đăng nhập. Hai blocker đã sửa và được soát lại; điểm đăng nhập sửa sau lần soát cuối, có test.

## Xem RAM trước khi khóa · 2026-12-24

Nhánh `fix/hold-check-before-lock`, không có migration, không đổi API.

- **Tạo đơn** xem bảng giữ chỗ trên RAM trước khi mở giao dịch. Phòng đã bị giữ hết thì trả `BOOKING_SOLD_OUT` ngay, không xếp hàng chờ khóa. Bước này chỉ được từ chối; ai qua được vẫn bị kiểm tra lại dưới khóa MySQL.
- **Kiểm chứng**: 775 unit, 52 E2E của UC-04, UC-07 và backend-review (gồm live E2E trên MySQL 8 local với schema tạm) đều đạt. Build, lint 0 lỗi. k6 18 vòng không bán vượt phòng; 300 yêu cầu vào phòng cuối cùng trung bình 404 ms, có vòng 506 ms.

## Số đơn theo từng trạng thái · 2026-12-24

Nhánh `fix/booking-status-counts`, không có migration.

- **`GET /booking/me`**: `summary` có thêm `createdCount`, `awaitingPaymentCount` và `checkedInCount`. `pendingCount` vẫn là tổng của hai số đầu; các trường cũ không đổi.
- **Kiểm chứng**: 775 unit, UC-04 E2E 6/6 và live trên MySQL 8 local 14/14 đều đạt. Build, lint 0 lỗi.

## Xem trước phòng trống bằng một yêu cầu · 2026-12-24

Nhánh `fix/availability-preview`, không có migration, API cũ giữ nguyên.

- **`GET /booking/available-rooms/preview`** (công khai): `locationId`, `bookingType`, `from`, `count` (tối đa 60), `hours` (chỉ cho `HOURLY`). Trả `{ availableRooms: number[] }` theo thứ tự từng đêm hoặc từng giờ; khung đã qua là 0. Đọc đơn đặt một lần cho mọi khung.
- Lịch trên web trước đây gọi 14 lần `available-rooms` mỗi khi mở một địa điểm.
- **Kiểm chứng**: 779 unit; live E2E trên MySQL 8 so 16 khung giờ và 4 đêm với từng yêu cầu lẻ, khớp hết. Build, lint 0 lỗi.

## Yêu cầu mở khóa tài khoản · 2026-12-24

Nhánh `023-account-unlock-request`, spec `specs/023-account-unlock-request/`. **Có migration** `1798934400000-account-unlock-request` (1 bảng, 2 cột), phải chạy trên schema chính trước khi bật server mới.

- **Đăng nhập** của tài khoản bị khóa, đúng mật khẩu, email đã xác thực: `401 AUTH_ACCOUNT_BLOCKED` kèm `lock` (lý do, thời điểm, yêu cầu mới nhất).
- **`POST /auth/unlock-requests`** (công khai, 10 lần/phút): email, mật khẩu, lời nhắn. Mỗi tài khoản một yêu cầu đang chờ.
- **Quản trị viên**: `GET /admin/account-unlock-requests`, `PATCH /admin/account-unlock-requests/:id/reject`. Mở khóa tài khoản là chấp nhận yêu cầu. Kết quả gửi qua email.
- **Thay đổi phá vỡ**: `PATCH /admin/users/:id/status` bắt buộc `reason` khi khóa. CMS hiện tại báo lỗi nếu bỏ trống lý do.
- **Kiểm chứng**: 784 unit; mọi bộ E2E, gồm live trên MySQL 8 local với schema tạm và `uc01-live-db` trên server tạm, đều đạt. Build, lint 0 lỗi. Email, payOS, FCM dùng stub. Review độc lập: 0 blocker.
- **NEXT -> `cms-datn`**: bắt buộc lý do khi khóa, danh sách yêu cầu mở khóa tài khoản, màn đăng nhập hiện lý do và gửi yêu cầu cho Chủ cơ sở, thông báo `ACCOUNT_UNLOCK_REQUESTED`; rồi `fe-datn`, `mobile-app`: màn đăng nhập hiện lý do và gửi yêu cầu.
