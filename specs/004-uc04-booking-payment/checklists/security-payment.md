# Security, Concurrency & Payment Requirements Checklist: UC-04

**Purpose**: Validate completeness, clarity, and consistency of security, concurrency, financial, and lifecycle requirements before implementation.
**Created**: 2026-12-18
**Feature**: [spec.md](spec.md)

*Note: Reviewer-owned requirements-quality artifact. `[x]` indicates reviewer sign-off of requirement quality, not implementation completion.*

## Anti-Tampering & Authorization

- [x] CHK001 Are self-booking prohibition rules explicitly specified with owner vs customer identity boundary and error expectation? [Completeness, Spec §FR-001]
- [x] CHK002 Is server-side price authority explicitly required to ignore client-supplied `totalAmount` values for both `HOURLY` and `NIGHTLY` modes? [Clarity, Spec §FR-001]
- [x] CHK003 Are ownership checks documented consistently across booking checkout, payment SSE streaming, and booking cancellation? [Consistency, Spec §FR-004, §FR-005, §FR-006]
- [x] CHK004 Are location eligibility requirements (`isActive` and `!isLocked`) explicitly specified for booking creation? [Completeness, Spec §FR-001]

## Concurrency & Hold-Slot Lifecycle

- [x] CHK005 Is the temporary hold window quantified (`10` minutes / `600s`) across creation, checkout rejection, and background expiration? [Clarity, Spec §FR-002, §FR-003, §FR-004]
- [x] CHK006 Are both tiers of the two-tier hold-slot mechanism (in-process `600s` TTL cache + pessimistic DB row lock) clearly delineated without introducing ambiguity on which tier guarantees zero overbooking? [Clarity, Spec §FR-002, Q-02]
- [x] CHK007 Are expiration scheduler isolation requirements (row-skip locking and per-booking independent transaction) and availability recovery for both `NIGHTLY` and `HOURLY` specified? [Coverage, Spec §FR-003]

## Payment Gateway, Webhook & SSE Security

- [x] CHK008 Are transaction boundaries between database writes and external payment gateway calls explicitly separated? [Completeness, Spec §FR-004]
- [x] CHK009 Are concurrent duplicate webhook race scenarios explicitly addressed alongside sequential duplicates and invalid signatures? [Coverage, Edge Cases, Spec §FR-005]
- [x] CHK010 Are late-payment webhook reconciliation requirements specified so closed/expired bookings are never silently overwritten? [Edge Case, Spec §FR-005]
- [x] CHK011 Are SSE stream token verification, session revocation handling, and absence of raw token logging documented? [Completeness, Spec §FR-005]

## Cancellation, Deposit Refund & History

- [x] CHK012 Is the refund lead-time anchor unambiguously defined for both `HOURLY` (`startTime`) and `NIGHTLY` (`14:00` GMT+7) bookings? [Clarity, Spec §FR-007]
- [x] CHK013 Is the refund calculation base explicitly anchored to the paid 15% deposit rather than the 100% booking total? [Consistency, Spec §FR-007]
- [x] CHK014 Are `< 24h` (`0%` refund) cancellation rules consistent across bank detail omission, zero refund request creation, and preserved `PAID` payment status? [Consistency, Spec §FR-007, Q-03]
- [x] CHK015 Are booking history filter requirements explicitly covering zero/falsy status values (`CREATED = 0`, `PENDING_PAYMENT = 1`) and joined payment/refund fields? [Completeness, Spec §FR-008]

## Notes

- `/speckit-implement` reads this checklist before implementation and does not alter unchecked boxes; reviewer signs off items at Gate 2 / review.
