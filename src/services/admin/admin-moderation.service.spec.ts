jest.mock('typeorm-transactional', () => ({
  IsolationLevel: { READ_COMMITTED: 'READ COMMITTED' },
  Transactional: () => () => undefined,
  runOnTransactionCommit: jest.fn(),
}));

import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { PaymentStatus, RefundStatus } from '@/assets/enum/payment.enum';
import { AdminModerationService } from './admin-moderation.service';

describe('AdminModerationService refunds', () => {
  const refunds = { findOne: jest.fn(), save: jest.fn() };
  const payments = { update: jest.fn() };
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
    notifications as never,
    emails as never,
  );

  beforeEach(() => {
    jest.resetAllMocks();
    refunds.findOne.mockResolvedValue({
      id: 3,
      userId: 8,
      paymentId: 7,
      refundAmount: 100,
      status: RefundStatus.PENDING,
    });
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
    const saved = await service.updateRefundStatus(
      3,
      { status: 'COMPLETED', adminNote: 'FT123' },
      99,
    );

    expect(refunds.findOne).toHaveBeenCalledWith({
      where: { id: 3 },
      lock: { mode: 'pessimistic_write' },
    });
    expect(saved).toMatchObject({
      status: RefundStatus.COMPLETED,
      adminNote: 'FT123',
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

  it('rejects missing and already processed requests', async () => {
    refunds.findOne.mockResolvedValueOnce(null);
    await expect(
      service.updateRefundStatus(3, { status: 'COMPLETED' }, 99),
    ).rejects.toThrow(NotFoundException);

    refunds.findOne.mockResolvedValueOnce({ status: RefundStatus.COMPLETED });
    await expect(
      service.updateRefundStatus(3, { status: 'COMPLETED' }, 99),
    ).rejects.toThrow(ConflictException);
    expect(refunds.save).not.toHaveBeenCalled();
  });
});
