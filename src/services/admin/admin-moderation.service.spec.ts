jest.mock('typeorm-transactional', () => ({
  IsolationLevel: { READ_COMMITTED: 'READ COMMITTED' },
  Transactional: () => () => undefined,
  runOnTransactionCommit: jest.fn(),
}));

import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { PaymentStatus, RefundStatus } from '@/assets/enum/payment.enum';
import { TBBooking } from '@/entities/booking.entity';
import { AdminModerationService } from './admin-moderation.service';

describe('AdminModerationService refunds', () => {
  const manager = { exists: jest.fn(), findOne: jest.fn() };
  const refunds = {
    findOne: jest.fn(),
    save: jest.fn(),
    exists: jest.fn(),
    manager,
  };
  const payments = { update: jest.fn(), findOne: jest.fn() };
  const notifications = { stage: jest.fn() };
  const emails = { stage: jest.fn() };
  const reports = { findOne: jest.fn(), save: jest.fn() };
  const reviews = { save: jest.fn() };
  const reviewRepository = {
    findById: jest.fn(),
    recalculateLocationAverageRating: jest.fn(),
  };
  const service = new AdminModerationService(
    {} as never,
    {} as never,
    reports as never,
    reviews as never,
    refunds as never,
    payments as never,
    reviewRepository as never,
    {} as never,
    notifications as never,
    emails as never,
  );

  const given = (status: RefundStatus, changes: object = {}) =>
    refunds.findOne.mockResolvedValue({
      id: 3,
      userId: 8,
      paymentId: 7,
      bookingId: 5,
      refundAmount: 100,
      needsReview: false,
      status,
      ...changes,
    });

  beforeEach(() => {
    jest.resetAllMocks();
    given(RefundStatus.PENDING);
    refunds.save.mockImplementation((row: object) => Promise.resolve(row));
  });

  it('locks the review before hiding it, so an owner reply is not undone', async () => {
    reports.findOne.mockResolvedValue({ id: 1, reviewId: 5 });
    reviewRepository.findById.mockResolvedValue({ id: 5, locationId: 20 });
    await service.resolveReviewReport(1, {
      status: 'RESOLVED',
      hideReview: true,
    });
    expect(reviewRepository.findById).toHaveBeenCalledWith(5, true);
    expect(reviews.save).toHaveBeenCalledWith(
      expect.objectContaining({ id: 5, isHidden: true }),
    );
    expect(
      reviewRepository.recalculateLocationAverageRating,
    ).toHaveBeenCalledWith(20);
  });

  it('locks the row, records who completed it and refunds the payment', async () => {
    given(RefundStatus.MANUAL, { manualBy: 99 });
    const saved = await service.updateRefundStatus(
      3,
      { status: 'COMPLETED', adminNote: 'Tay', transferReference: 'FT123' },
      99,
    );

    expect(refunds.findOne).toHaveBeenCalledWith({
      where: { id: 3 },
      lock: { mode: 'pessimistic_write' },
    });
    expect(saved).toMatchObject({
      status: RefundStatus.COMPLETED,
      adminNote: 'Tay',
      transferReference: 'FT123',
      processedBy: 99,
    });
    expect(saved.processedAt).toBeInstanceOf(Date);
    expect(payments.update).toHaveBeenCalledWith(
      { id: 7 },
      { status: PaymentStatus.REFUNDED },
    );
  });

  it('stores the rejection reason, returns the payment to PAID and emails the contact', async () => {
    process.env.SUPPORT_ZALO = '0900000000';
    await service.updateRefundStatus(
      3,
      { status: 'REJECTED', adminNote: 'Sai tài khoản' },
      99,
    );

    expect(refunds.save).toHaveBeenCalledWith(
      expect.objectContaining({
        status: RefundStatus.REJECTED,
        adminNote: 'Sai tài khoản',
        processedBy: 99,
      }),
    );
    // Exactly the status: writing paidAt would move the deposit to another period.
    expect(payments.update).toHaveBeenCalledWith(
      { id: 7 },
      { status: PaymentStatus.PAID },
    );
    const [email] = emails.stage.mock.calls[0] as [
      { userId: number; lines: string[] },
    ];
    expect(email.userId).toBe(8);
    expect(email.lines.join()).toContain('Sai tài khoản');
    expect(email.lines.join()).toContain('0900000000');
    // The second argument is what makes it a push, not only an in-app notice.
    expect(notifications.stage).toHaveBeenLastCalledWith(
      [
        expect.objectContaining({
          message: expect.stringContaining('0900000000') as string,
        }),
      ],
      8,
    );
    delete process.env.SUPPORT_ZALO;
  });

  it('requires a reason to reject', async () => {
    await expect(
      service.updateRefundStatus(3, { status: 'REJECTED' }, 99),
    ).rejects.toThrow(BadRequestException);
    expect(refunds.save).not.toHaveBeenCalled();
    expect(payments.update).not.toHaveBeenCalled();
  });

  it('records a manual transfer only for the admin who holds it', async () => {
    const complete = (transferReference?: string) =>
      service.updateRefundStatus(
        3,
        { status: 'COMPLETED', transferReference },
        99,
      );
    await expect(complete('FT1')).rejects.toThrow(ConflictException);
    given(RefundStatus.MANUAL, { manualBy: 99 });
    await expect(complete()).rejects.toThrow(BadRequestException);
    given(RefundStatus.MANUAL, { manualBy: 5 });
    manager.exists.mockResolvedValue(true);
    await expect(complete('FT1')).rejects.toThrow(ForbiddenException);
    // The holder's account was blocked: somebody else must be able to finish.
    manager.exists.mockResolvedValue(false);
    await expect(complete('FT1')).resolves.toMatchObject({
      status: RefundStatus.COMPLETED,
    });
  });

  it.each([
    RefundStatus.PROCESSING,
    RefundStatus.COMPLETED,
    RefundStatus.REJECTED,
  ])('leaves a %s refund alone', async (status) => {
    given(status);
    for (const run of [
      service.claimManualRefund(3, 99),
      service.releaseManualRefund(3, 99),
      service.requestBankUpdate(3, 'x'),
      service.cancelBankUpdate(3),
      service.updateRefundStatus(3, { status: 'REJECTED', adminNote: 'x' }, 9),
    ])
      await expect(run).rejects.toThrow(ConflictException);
    expect(refunds.save).not.toHaveBeenCalled();
  });

  it('never returns a questioned refund to the approve-all queue', async () => {
    given(RefundStatus.MANUAL, { manualBy: 99 });
    await expect(service.releaseManualRefund(3, 99)).resolves.toMatchObject({
      status: RefundStatus.PENDING,
    });
    given(RefundStatus.MANUAL, { manualBy: 99, needsReview: true });
    await expect(service.releaseManualRefund(3, 99)).resolves.toMatchObject({
      status: RefundStatus.FAILED,
    });
    given(RefundStatus.NEEDS_BANK_INFO);
    await expect(service.cancelBankUpdate(3)).resolves.toMatchObject({
      status: RefundStatus.FAILED,
    });
  });

  it.each([RefundStatus.FAILED, RefundStatus.NEEDS_BANK_INFO])(
    'lets an admin reject or hold a %s refund',
    async (status) => {
      given(status);
      await expect(
        service.updateRefundStatus(
          3,
          { status: 'REJECTED', adminNote: 'x' },
          99,
        ),
      ).resolves.toMatchObject({ status: RefundStatus.REJECTED });
      given(status);
      await expect(service.claimManualRefund(3, 99)).resolves.toMatchObject({
        status: RefundStatus.MANUAL,
        manualBy: 99,
      });
    },
  );

  it('keeps a refund without an account waiting for the guest', async () => {
    const empty = { accountNumber: '', needsReview: true };
    given(RefundStatus.NEEDS_BANK_INFO, empty);
    await expect(service.cancelBankUpdate(3)).rejects.toThrow(
      ConflictException,
    );
    given(RefundStatus.MANUAL, { ...empty, manualBy: 99 });
    await expect(service.releaseManualRefund(3, 99)).resolves.toMatchObject({
      status: RefundStatus.NEEDS_BANK_INFO,
    });
  });

  it('cannot reject the refund an admin promised by cancelling', async () => {
    manager.exists.mockResolvedValue(true);
    await expect(
      service.updateRefundStatus(3, { status: 'REJECTED', adminNote: 'x' }, 99),
    ).rejects.toThrow(ConflictException);
    expect(refunds.save).not.toHaveBeenCalled();
  });

  it('refuses a bank reference that already closed another refund', async () => {
    given(RefundStatus.MANUAL, { manualBy: 99 });
    refunds.exists.mockResolvedValue(true);
    await expect(
      service.updateRefundStatus(
        3,
        { status: 'COMPLETED', transferReference: 'FT-10' },
        99,
      ),
    ).rejects.toThrow(ConflictException);
    expect(refunds.save).not.toHaveBeenCalled();
  });

  it.each([
    ['tên lạ', null], // picked by an admin: may be picked again
    ['Vietcombank', '970436'],
  ])(
    'after a failure, the bank follows the guest: %s',
    async (bankName, bin) => {
      given(RefundStatus.PROCESSING, { bankName, bankBin: '970422' });
      await service.failRefundTransfer(3);
      expect(refunds.save).toHaveBeenCalledWith(
        expect.objectContaining({ status: RefundStatus.FAILED, bankBin: bin }),
      );
    },
  );

  it('asks the guest again with a new notice every round', async () => {
    await service.requestBankUpdate(3, 'Sai số');
    given(RefundStatus.PENDING);
    await service.requestBankUpdate(3, 'Vẫn sai');
    const keys = (
      notifications.stage.mock.calls as [{ eventKey: string }[], number][]
    ).map(([[{ eventKey }], pushTo]) => {
      expect(pushTo).toBe(8);
      return eventKey;
    });
    expect(new Set(keys).size).toBe(2);
    expect(emails.stage).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['ABC123', { bookingCode: 'ABC123' }],
    [null, null], // the booking can no longer be read
  ])('leads the guest to booking %s', async (bookingCode, booking) => {
    manager.findOne.mockResolvedValue(booking);
    await service.requestBankUpdate(3, 'Sai số');
    expect(manager.findOne).toHaveBeenCalledWith(
      TBBooking,
      expect.objectContaining({ where: { id: 5 } }),
    );
    expect(notifications.stage).toHaveBeenCalledWith(
      [
        expect.objectContaining({
          userId: 8,
          bookingCode,
          audience: 'client',
        }),
      ],
      8,
    );
  });

  it('rejects missing and already processed requests', async () => {
    refunds.findOne.mockResolvedValueOnce(null);
    await expect(
      service.updateRefundStatus(
        3,
        { status: 'COMPLETED', transferReference: 'FT1' },
        99,
      ),
    ).rejects.toThrow(NotFoundException);

    refunds.findOne.mockResolvedValueOnce({ status: RefundStatus.COMPLETED });
    await expect(
      service.updateRefundStatus(
        3,
        { status: 'COMPLETED', transferReference: 'FT1' },
        99,
      ),
    ).rejects.toThrow(ConflictException);
    expect(refunds.save).not.toHaveBeenCalled();
  });
});
