# Quickstart & Verification Guide — UC-04 (`004-uc04-booking-payment`)

All commands run from `d:\DATN\CODE\be-datn` in Windows PowerShell 5.1.

## 1. Static Checks & Unit Tests

```powershell
Set-Location "d:\DATN\CODE\be-datn"
npx eslint "{src,apps,libs,test}/**/*.ts" --max-warnings=0; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
npm run build; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
npm test -- --runInBand; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
```

## 2. Mocked End-to-End Tests

```powershell
Set-Location "d:\DATN\CODE\be-datn"
npm run test:e2e -- --runInBand; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
```

Covers [uc04-booking-payment.e2e-spec.ts](file:///d:/DATN/CODE/be-datn/test/uc04-booking-payment.e2e-spec.ts) (`UC-04.1`–`UC-04.5` contracts, anti-self-booking, server pricing, 10m hold expiration, concurrent webhook idempotency, deposit-based 100%/50%/0% refund tiers, and `GET /booking/me` status=0/1 filtering).

## 3. Live Full-Stack MySQL + Migrations E2E

Requires local MySQL 8.0 listening on `127.0.0.1:3306` (credentials from `.env`). The test creates a disposable `uc04_e2e_*` schema, runs all TypeORM migrations (including `1797638400000-uc04-booking-hold-and-payment.ts`) and verifies rollback/re-up, boots NestJS HTTP + SSE with a deterministic `IPaymentGateway` stub for PayOS RPC/HMAC verification, exercises:
- `UC-04.1`: Booking creation (`HOURLY` & `NIGHTLY`), server-side `totalAmount`, anti-self-booking (`403`), concurrent booking zero-overbooking race, and 10m hold expiration scheduler.
- `UC-04.2`: Checkout hold-expiry rejection (`400`), valid checkout returning `paymentId` + `holdExpiresAt`, 20 concurrent identical PayOS webhooks (`20/20` HTTP `200`, `1` transition, `paidAt` set, `BOOKING_CREATED` + `PAYMENT_SUCCEEDED` notifications), and SSE `/transactions/stream`.
- `UC-04.3` & `UC-04.4`: Unpaid cancel, `>= 72h` (`100%` deposit refund), `24h–72h` (`50%` deposit refund), and `< 24h` (`0%` deposit refund without bank fields, `TBRefundRequest` omitted, `TBPayment.status = PAID`).
- `UC-04.5`: `GET /booking/me?status=0`, `?status=1`, `summary.allCount`, and joined payment/refund summaries.
- Drops the disposable schema in `afterAll`.

```powershell
Set-Location "d:\DATN\CODE\be-datn"
$env:LIVE_E2E = "1"
npx jest --config ./test/jest-e2e.json test/uc04-live-db.e2e-spec.ts --runInBand
$exitCode = $LASTEXITCODE
Remove-Item Env:LIVE_E2E -ErrorAction SilentlyContinue
exit $exitCode
```

## PayOS redirects

Set trusted absolute HTTP(S) URLs with `PAYOS_RETURN_URL` and `PAYOS_CANCEL_URL` in production. Non-production defaults to `http://localhost:5173/` for both. Live MySQL E2E supplies fixture URLs and stubs the remote gateway.
