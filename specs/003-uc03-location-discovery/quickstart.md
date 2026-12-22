# Quickstart Verification Guide — UC-03 (`be-datn`)

**Feature**: `003-uc03-location-discovery` | **Date**: 2026-12-18

## Prerequisites

- Working directory: `d:\DATN\CODE\be-datn`
- Node.js + npm dependencies installed
- Local MySQL 8.0 running on `127.0.0.1:3306` (required only for `LIVE_E2E=1` run)

## Verification Commands

1. **TypeScript Build & Repository Lint**:
   ```powershell
   npm run build
   if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
   npm run lint
   if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
   ```
   Expected: `0` build errors, `0` ESLint errors/warnings.

2. **Unit Tests (Location & Booking Discovery/Availability)**:
   ```powershell
   npm test -- --runInBand
   ```
   Expected: All Jest unit suites pass (including `location.service.spec.ts`, `location.repository.spec.ts`, `booking.service.spec.ts`).

3. **Mocked E2E Tests**:
   ```powershell
   npm run test:e2e -- --runInBand
   ```
   Expected: `test/uc03-location-discovery.e2e-spec.ts` and existing E2E suites pass.

4. **Live Full-Stack E2E (MySQL 3306 + Migrations + Real HTTP)**:
   ```powershell
   $env:LIVE_E2E="1"; npx jest --config ./test/jest-e2e.json test/uc03-live-db.e2e-spec.ts --runInBand
   ```
   Expected: Applies all TypeORM migrations (including `1797552000000-uc03-location-is-locked.ts`) against an isolated temporary MySQL schema, creates disposable `e2e-*` accounts and test locations/bookings, verifies `UC-03.1`–`UC-03.5` end-to-end against real HTTP endpoints (`GET /locations`, `GET /locations/:id`, `GET /locations/:id/related`, `GET /booking/available-rooms`, `POST /locations/:id/toggle-favourite`), and drops the temporary schema cleanly on teardown.
