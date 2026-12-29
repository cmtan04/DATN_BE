import { BadGatewayException, Logger } from '@nestjs/common';
import { appError } from '@common/errors/app-error';
import { ConfigService } from '@nestjs/config';
import { HoldSlotCacheService } from './hold-slot-cache.service';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { DataSource } from 'typeorm';
import { runOnTransactionCommit } from 'typeorm-transactional';
import { NotificationType } from '@/assets/enum/notification.enum';
import {
  BookingStatus,
  NoShowState,
  PaymentStatus,
  RefundStatus,
} from '@/assets/enum/payment.enum';
import { TBBooking } from '@/entities/booking.entity';
import { BookingProcessService } from './bookingProcess.service';
import { BookingService } from './booking.service';
import { NotificationWriter } from './notification-writer.service';
import { PaymentService } from './payment.service';
import { UserService } from './user.service';

jest.mock('@/utils/nanoID.util', () => ({
  generateCode: () => 'TEST-BOOKING',
}));

jest.mock('typeorm-transactional', () => ({
  IsolationLevel: { READ_COMMITTED: 'READ COMMITTED' },
  Transactional: () => () => undefined,
  runOnTransactionCommit: jest.fn(),
}));

describe('UC-02 booking transitions', () => {
  const booking = {
    id: 5,
    userId: 11,
    locationId: 8,
    bookingCode: 'TEST-BOOKING',
    status: BookingStatus.PENDING_PAYMENT,
    createdAt: new Date(0),
    holdExpiresAt: new Date('2099-01-01'),
    endTime: new Date('2099-01-01'),
  };
  const payment = {
    id: 7,
    bookingId: booking.id,
    status: PaymentStatus.UNPAID,
    amount: 15,
  };
  const bookings = {
    findBooking: jest.fn(),
    lockBooking: jest.fn(),
    updateBookingStatus: jest.fn(),
    restoreBookingAvailabilities: jest.fn(),
    findExpiredBookings: jest.fn(),
    validateBookingCanBeCancelled: jest.fn(),
    validateBankDetails: jest.fn(),
  };
  const payments = {
    findPaymentByOrderCode: jest.fn(),
    findPayments: jest.fn(),
    findExistingUnpaidPayment: jest.fn(),
    markLinkOpen: jest.fn(),
    markLinkClosed: jest.fn(),
    findPendingLinkClosures: jest.fn(),
    tryInsertWebhookEvent: jest.fn(),
    createPayment: jest.fn(),
    savePayment: jest.fn(),
    getBookingDeposit: jest.fn(),
    updatePaymentCheckoutDetails: jest.fn(),
    updatePaymentStatus: jest.fn(),
    emitPaymentEvent: jest.fn(),
    createAndSaveRefundRequest: jest.fn(),
  };
  const payos = {
    verifyWebhook: jest.fn(),
    createPaymentLink: jest.fn(),
    cancelPaymentLink: jest.fn(),
    retrievePaymentLink: jest.fn(),
  };
  const users = { getCurrentUser: jest.fn() };
  const writer = {
    stage: jest.fn(),
    bookingNotifications: jest.fn(),
    activeAdminIds: jest.fn(),
  };
  const manager = {
    update: jest.fn(),
    findOne: jest.fn(),
    findOneOrFail: jest.fn(),
    save: jest.fn(),
    exists: jest.fn(),
  };
  const events = new EventEmitter2();
  const emails = { stage: jest.fn() };
  const service = new BookingProcessService(
    { manager } as unknown as DataSource,
    bookings as unknown as BookingService,
    payments as unknown as PaymentService,
    payos,
    users as unknown as UserService,
    writer as unknown as NotificationWriter,
    events,
    new HoldSlotCacheService(),
    new ConfigService({ NODE_ENV: 'test' }),
    emails as never,
  );
  const webhook = { desc: 'fixture' } as Parameters<
    BookingProcessService['handleWebhook']
  >[0];

  beforeEach(() => {
    jest.resetAllMocks();
    payos.cancelPaymentLink.mockResolvedValue({ status: 'CANCELLED' });
    payments.findPendingLinkClosures.mockResolvedValue([]);
    events.removeAllListeners();
    bookings.lockBooking.mockResolvedValue(booking);
    bookings.findExpiredBookings.mockResolvedValue([booking]);
    payments.findPaymentByOrderCode.mockResolvedValue(payment);
    payments.tryInsertWebhookEvent.mockResolvedValue(true);
    payments.findPayments.mockImplementation(
      (where: { id?: number; status?: PaymentStatus }) =>
        Promise.resolve(where.status === PaymentStatus.PAID ? [] : [payment]),
    );
    payos.verifyWebhook.mockResolvedValue({
      orderCode: 723,
      transactionDateTime: '2026-12-17T12:05:00Z',
      code: '00',
      amount: 15,
    });
    manager.findOne.mockResolvedValue({ ownerId: 9 });
    writer.stage.mockResolvedValue(true);
    writer.activeAdminIds.mockResolvedValue([4]);
    bookings.validateBookingCanBeCancelled.mockImplementation(
      (status: BookingStatus) =>
        BookingService.prototype.validateBookingCanBeCancelled(status),
    );
    writer.bookingNotifications.mockResolvedValue([]);
  });

  it('publishes one confirmation only for a legitimate transition and reuses the payment SSE', async () => {
    const onEmail = jest.fn();
    events.on('payment.succeeded', onEmail);
    await service.handleWebhook(webhook);
    expect(payments.updatePaymentStatus).toHaveBeenCalledWith(
      { id: payment.id },
      PaymentStatus.PAID,
    );
    expect(bookings.updateBookingStatus).toHaveBeenCalledWith(
      booking.id,
      BookingStatus.CONFIRMED,
    );
    expect(writer.stage).toHaveBeenCalledWith(
      [
        expect.objectContaining({
          type: NotificationType.PAYMENT_SUCCEEDED,
          userId: 9,
          audience: 'cms',
          eventKey: 'payment:7:succeeded:owner',
          message: expect.stringContaining('TEST-BOOKING') as string,
        }),
      ],
      9,
    );
    expect(writer.stage).toHaveBeenCalledWith(
      [
        expect.objectContaining({
          type: NotificationType.PAYMENT_SUCCEEDED,
          userId: booking.userId,
          audience: 'client',
          eventKey: 'payment:7:succeeded',
          bookingCode: 'TEST-BOOKING',
        }),
      ],
      booking.userId,
    );
    expect(payments.emitPaymentEvent).toHaveBeenCalledWith(
      payment.id,
      expect.objectContaining({ bookingStatus: BookingStatus.CONFIRMED }),
    );
    expect(onEmail).not.toHaveBeenCalled();
    for (const [commit] of jest.mocked(runOnTransactionCommit).mock.calls)
      commit();
    await new Promise<void>((resolve) => setImmediate(resolve));
    expect(onEmail).toHaveBeenCalledTimes(1);
  });

  it('only alerts admins about money for a booking that is settled already', async () => {
    bookings.lockBooking.mockResolvedValue({
      ...booking,
      status: BookingStatus.CONFIRMED,
    });
    await service.handleWebhook(webhook);
    expect(payments.tryInsertWebhookEvent).toHaveBeenCalledWith(
      '723_2026-12-17 19:05:00',
      'verified_late_payment_requires_reconciliation',
      expect.any(Object),
      { paymentId: payment.id, amount: 15 },
    );
    expect(bookings.updateBookingStatus).not.toHaveBeenCalled();
    expect(payments.updatePaymentStatus).not.toHaveBeenCalled();
    expect(payments.createAndSaveRefundRequest).not.toHaveBeenCalled();
    expect(writer.stage).toHaveBeenCalledTimes(1);
    expect(writer.stage).toHaveBeenCalledWith([
      expect.objectContaining({
        userId: 4,
        audience: 'cms',
        eventKey: 'payment:7:reconcile:723_2026-12-17 19:05:00',
        message: expect.stringContaining('TEST-BOOKING') as string,
      }),
    ]);
    expect(payments.emitPaymentEvent).not.toHaveBeenCalled();
  });

  const expectFullRefund = () => {
    expect(payments.createAndSaveRefundRequest).toHaveBeenCalledTimes(1);
    expect(payments.createAndSaveRefundRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        bookingId: booking.id,
        paymentId: payment.id,
        userId: booking.userId,
        status: RefundStatus.NEEDS_BANK_INFO,
        refundAmount: 15,
        cancellationFee: 0,
        refundPercentage: 100,
        needsReview: true,
      }),
    );
    expect(payments.updatePaymentStatus).toHaveBeenLastCalledWith(
      { id: payment.id },
      PaymentStatus.REFUND_PENDING,
    );
    expect(writer.stage).toHaveBeenCalledWith(
      [
        expect.objectContaining({
          userId: booking.userId,
          type: NotificationType.REFUND_BANK_INFO_REQUIRED,
          audience: 'client',
          bookingCode: 'TEST-BOOKING',
        }),
      ],
      booking.userId,
    );
    expect(emails.stage).toHaveBeenCalledTimes(1);
  };

  it('refunds a deposit that arrives after the booking was closed', async () => {
    bookings.lockBooking.mockResolvedValue({
      ...booking,
      status: BookingStatus.CANCELLED,
    });
    await service.handleWebhook(webhook);
    expectFullRefund();
    expect(bookings.updateBookingStatus).not.toHaveBeenCalled();
    expect(payments.emitPaymentEvent).not.toHaveBeenCalled();
  });

  it('leaves a wrong late amount to the admins', async () => {
    bookings.lockBooking.mockResolvedValue({
      ...booking,
      status: BookingStatus.CANCELLED,
    });
    payos.verifyWebhook.mockResolvedValue({
      orderCode: 723,
      transactionDateTime: '2026-12-17 19:05:00',
      code: '00',
      amount: 9,
    });
    await service.handleWebhook(webhook);
    expect(payments.createAndSaveRefundRequest).not.toHaveBeenCalled();
    expect(writer.stage).toHaveBeenCalledTimes(1);
  });

  it('closes and refunds when the money arrives after the whole stay', async () => {
    bookings.lockBooking.mockResolvedValue({
      ...booking,
      endTime: new Date(Date.now() - 1000),
    });
    await service.handleWebhook(webhook);
    expect(bookings.updateBookingStatus).toHaveBeenCalledWith(
      booking.id,
      BookingStatus.CANCELLED,
    );
    expect(bookings.restoreBookingAvailabilities).toHaveBeenCalledTimes(1);
    expectFullRefund();
  });

  describe('when the webhook never arrived', () => {
    const expired = { ...booking, holdExpiresAt: new Date(0) };
    const open = { ...payment, payosOrderCode: 723, linkClosedAt: null };
    const link = {
      status: 'PAID',
      transactions: [
        { amount: 15, transactionDateTime: '2026-12-17T19:05:00+07:00' },
      ],
    };

    beforeEach(() => {
      bookings.lockBooking.mockResolvedValue(expired);
      payments.findPayments.mockImplementation(
        (where: { status?: PaymentStatus }) =>
          Promise.resolve(where.status === PaymentStatus.PAID ? [] : [open]),
      );
      payos.cancelPaymentLink.mockResolvedValue(null);
      payos.retrievePaymentLink.mockResolvedValue(link);
    });

    it('confirms the booking instead of expiring it', async () => {
      const row = { ...expired };
      bookings.lockBooking.mockImplementation(() => Promise.resolve(row));
      bookings.updateBookingStatus.mockImplementation(
        (_id: number, status: BookingStatus) => {
          row.status = status;
        },
      );
      await service.handleExpiredBookings();
      expect(payments.tryInsertWebhookEvent).toHaveBeenCalledWith(
        '723_2026-12-17 19:05:00',
        expect.any(String),
        expect.any(Object),
        { paymentId: payment.id, amount: 15 },
      );
      expect(bookings.updateBookingStatus.mock.calls).toEqual([
        [booking.id, BookingStatus.CONFIRMED],
      ]);
      expect(payments.emitPaymentEvent).toHaveBeenCalledTimes(1);
      expect(payments.markLinkClosed).toHaveBeenCalledWith(payment.id);
    });

    it('still releases rooms on time, asking only once, when payOS is down', async () => {
      bookings.findExpiredBookings.mockResolvedValue([expired, expired]);
      payos.retrievePaymentLink.mockRejectedValue(
        new BadGatewayException('down'),
      );
      await service.handleExpiredBookings();
      expect(payos.retrievePaymentLink).toHaveBeenCalledTimes(1);
      expect(
        bookings.updateBookingStatus.mock.calls.map(([, status]) => status),
      ).toEqual([BookingStatus.CANCELLED, BookingStatus.CANCELLED]);
      expect(payments.markLinkClosed).not.toHaveBeenCalled();
    });

    it('keeps asking about other bookings when payOS refuses one link', async () => {
      bookings.findExpiredBookings.mockResolvedValue([expired, expired]);
      payos.retrievePaymentLink.mockRejectedValue(new Error('refused'));
      await service.handleExpiredBookings();
      expect(payos.retrievePaymentLink).toHaveBeenCalledTimes(2);
    });

    it.each([
      [1, 0],
      [11, 1],
    ])(
      'keeps a paid room %s minutes after its hold when saving fails: %s cancellations',
      async (minutes, cancellations) => {
        const late = {
          ...booking,
          holdExpiresAt: new Date(Date.now() - minutes * 60_000),
        };
        bookings.findExpiredBookings.mockResolvedValue([late]);
        bookings.lockBooking.mockResolvedValue(late);
        payments.tryInsertWebhookEvent.mockRejectedValue(new Error('db'));
        await service.handleExpiredBookings();
        expect(bookings.updateBookingStatus).toHaveBeenCalledTimes(
          cancellations,
        );
      },
    );

    it('refunds a paid link of a closed booking and stops asking about it', async () => {
      bookings.lockBooking.mockResolvedValue({
        ...expired,
        status: BookingStatus.CANCELLED,
      });
      payments.findPendingLinkClosures.mockResolvedValue([open]);
      await service.retryPaymentLinkClosures();
      expectFullRefund();
      expect(payments.markLinkClosed).toHaveBeenCalledWith(payment.id);
    });

    it('asks again later when the money could not be recorded', async () => {
      payments.findPendingLinkClosures.mockResolvedValue([open]);
      payments.tryInsertWebhookEvent.mockRejectedValue(new Error('db'));
      await service.retryPaymentLinkClosures();
      expect(payments.markLinkClosed).not.toHaveBeenCalled();
    });
  });

  it('alerts admins about a second transfer for a settled payment', async () => {
    payments.findPayments.mockResolvedValue([
      { ...payment, status: PaymentStatus.PAID },
    ]);
    bookings.lockBooking.mockResolvedValue({
      ...booking,
      status: BookingStatus.CONFIRMED,
    });
    await service.handleWebhook(webhook);
    expect(payments.tryInsertWebhookEvent).toHaveBeenCalledWith(
      '723_2026-12-17 19:05:00',
      'verified_duplicate_payment_requires_reconciliation',
      expect.any(Object),
      { paymentId: payment.id, amount: 15 },
    );
    expect(writer.stage).toHaveBeenCalledWith([
      expect.objectContaining({
        message: expect.stringContaining('thanh toán trước đó') as string,
      }),
    ]);
    expect(payments.updatePaymentStatus).not.toHaveBeenCalled();
  });

  it('alerts admins when the paid amount differs and leaves the hold untouched', async () => {
    payos.verifyWebhook.mockResolvedValue({
      orderCode: 723,
      transactionDateTime: '2026-12-17T12:05:00Z',
      code: '00',
      amount: 9,
    });
    await service.handleWebhook(webhook);
    expect(payments.tryInsertWebhookEvent).toHaveBeenCalledWith(
      '723_2026-12-17 19:05:00',
      'verified_amount_mismatch_requires_reconciliation',
      expect.any(Object),
      { paymentId: payment.id, amount: 9 },
    );
    expect(writer.stage).toHaveBeenCalledWith([
      expect.objectContaining({
        userId: 4,
        message: expect.stringMatching(/9 VND.*15 VND/) as string,
      }),
    ]);
    expect(bookings.updateBookingStatus).not.toHaveBeenCalled();
    expect(payments.updatePaymentStatus).not.toHaveBeenCalled();
  });

  it('persists the order code before PayOS can send the first webhook', async () => {
    bookings.findBooking.mockResolvedValue(booking);
    payments.getBookingDeposit.mockResolvedValue(15);
    const created = { ...payment, amount: 15 };
    payments.createPayment.mockResolvedValue(created);
    payments.findPayments.mockResolvedValue([created]);
    users.getCurrentUser.mockResolvedValue({ email: 'buyer@example.test' });
    payos.createPaymentLink.mockImplementation(async () => {
      expect(payments.savePayment).toHaveBeenCalledWith(
        expect.objectContaining({ id: payment.id, payosOrderCode: payment.id }),
      );
      return { orderCode: payment.id, qrCode: 'fixture' };
    });
    await expect(
      service.createCheckout(booking.userId, {
        bookingCode: booking.bookingCode,
      }),
    ).resolves.toMatchObject({
      paymentId: payment.id,
      depositAmount: 15,
      holdExpiresAt: booking.holdExpiresAt,
    });
    expect(payments.updatePaymentCheckoutDetails).toHaveBeenCalledWith(
      payment.id,
      { orderCode: payment.id, qrCode: 'fixture' },
    );
  });

  it('does not fan out or update statuses for a repeated provider event', async () => {
    payments.tryInsertWebhookEvent.mockResolvedValue(false);
    await expect(service.handleWebhook(webhook)).resolves.toEqual({
      message: 'Webhook already processed',
    });
    expect(payments.tryInsertWebhookEvent).toHaveBeenCalledTimes(1);
    expect(payments.updatePaymentStatus).not.toHaveBeenCalled();
    expect(writer.stage).not.toHaveBeenCalled();
  });

  it('closes a PayOS link created after the booking was cancelled', async () => {
    bookings.findBooking.mockResolvedValue(booking);
    bookings.lockBooking
      .mockResolvedValueOnce(booking)
      .mockResolvedValueOnce({ ...booking, status: BookingStatus.CANCELLED });
    payments.getBookingDeposit.mockResolvedValue(15);
    const created = { ...payment, amount: 15 };
    payments.createPayment.mockResolvedValue(created);
    payments.findPayments.mockResolvedValue([created]);
    users.getCurrentUser.mockResolvedValue({ email: 'buyer@example.test' });
    payos.createPaymentLink.mockResolvedValue({
      orderCode: payment.id,
      qrCode: 'fixture',
    });
    await expect(
      service.createCheckout(booking.userId, {
        bookingCode: booking.bookingCode,
      }),
    ).rejects.toMatchObject({ status: 400 });
    expect(payos.cancelPaymentLink).toHaveBeenCalledWith(
      payment.id,
      expect.any(String),
    );
    expect(payments.updatePaymentCheckoutDetails).not.toHaveBeenCalled();
  });

  it('rejects expired checkout before contacting PayOS', async () => {
    bookings.findBooking.mockResolvedValue(booking);
    bookings.lockBooking.mockResolvedValue({
      ...booking,
      holdExpiresAt: new Date(),
    });
    await expect(
      service.createCheckout(booking.userId, {
        bookingCode: booking.bookingCode,
      }),
    ).rejects.toMatchObject({ status: 400 });
    expect(payos.createPaymentLink).not.toHaveBeenCalled();
  });

  it('rejects invalid signatures before DB access', async () => {
    payos.verifyWebhook.mockRejectedValue(new Error('invalid signature'));
    await expect(service.handleWebhook(webhook)).rejects.toMatchObject({
      status: 400,
    });
    expect(payments.findPaymentByOrderCode).not.toHaveBeenCalled();
  });

  it('logs the database code behind a failed payment update', async () => {
    const log = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    payos.verifyWebhook.mockRejectedValue(
      appError('PAYMENT_UPDATE_FAILED', undefined, {
        cause: Object.assign(new Error('x'), { code: 'ER_LOCK_WAIT_TIMEOUT' }),
      }),
    );
    await expect(service.handleWebhook(webhook)).rejects.toMatchObject({
      status: 400,
    });
    expect(log).toHaveBeenCalledWith(
      expect.stringContaining('ER_LOCK_WAIT_TIMEOUT'),
    );
    log.mockRestore();
  });

  it('allows only one transition across twenty concurrent duplicate events', async () => {
    payments.tryInsertWebhookEvent
      .mockResolvedValue(false)
      .mockResolvedValueOnce(true);
    const responses = await Promise.all(
      Array.from({ length: 20 }, () => service.handleWebhook(webhook)),
    );
    expect(
      responses.filter(
        ({ message }) => message === 'Webhook already processed',
      ),
    ).toHaveLength(19);
    expect(
      payments.updatePaymentStatus.mock.calls.filter(
        ([, status]) => status === PaymentStatus.PAID,
      ),
    ).toHaveLength(1);
  });

  it('cancels a failed payment and restores inventory transactionally', async () => {
    payos.verifyWebhook.mockResolvedValue({
      orderCode: 723,
      transactionDateTime: '2026-12-17T12:05:00Z',
      code: '01',
      amount: 15,
    });
    await service.handleWebhook(webhook);
    expect(payments.updatePaymentStatus).toHaveBeenCalledWith(
      { id: payment.id },
      PaymentStatus.FAILED,
    );
    // No third argument: it would replace the note the customer wrote.
    expect(bookings.updateBookingStatus).toHaveBeenCalledWith(
      booking.id,
      BookingStatus.CANCELLED,
    );
    expect(bookings.restoreBookingAvailabilities).toHaveBeenCalledWith(
      booking,
      expect.any(Object),
    );
    expect(runOnTransactionCommit).toHaveBeenCalled();
  });

  it('acknowledges a signed dashboard check without looking up a payment', async () => {
    payos.verifyWebhook.mockResolvedValue({ orderCode: 123, code: '00' });
    await expect(service.handleWebhook(webhook)).resolves.toEqual({
      message: 'Webhook test received successfully',
    });
    expect(payments.findPaymentByOrderCode).not.toHaveBeenCalled();
    expect(writer.stage).not.toHaveBeenCalled();
  });

  it('skips the dashboard test order code when allocating a payment', async () => {
    const repository = {
      save: jest.fn(),
      delete: jest.fn(),
    };
    repository.save.mockImplementationOnce((record: { id?: number }) => {
      record.id = 123;
      return Promise.resolve(record);
    });
    repository.save.mockResolvedValueOnce({ id: 124 });
    const paymentService = new PaymentService(
      {} as never,
      {} as never,
      {} as never,
      events,
      { getRepository: () => repository } as unknown as DataSource,
    );
    await expect(
      paymentService.createPayment(booking.userId, booking as never, 15),
    ).resolves.toMatchObject({ id: 124 });
    expect(repository.delete).toHaveBeenCalledWith(123);
    expect(repository.save.mock.calls[1][0]).not.toHaveProperty('id');
  });

  it('skips a missing or already-cancelled order without restoring availability twice', async () => {
    const expired = { ...booking, holdExpiresAt: new Date(0) };
    bookings.findExpiredBookings.mockResolvedValue([expired, expired, expired]);
    bookings.lockBooking
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(expired)
      .mockResolvedValueOnce({ ...expired, status: BookingStatus.CANCELLED });
    await service.handleExpiredBookings();
    expect(bookings.lockBooking).toHaveBeenCalledTimes(3);
    expect(bookings.lockBooking).toHaveBeenCalledWith(booking.id);
    expect(bookings.restoreBookingAvailabilities).toHaveBeenCalledTimes(1);
    expect(payments.updatePaymentStatus).toHaveBeenCalledWith(
      { bookingId: booking.id, status: PaymentStatus.UNPAID },
      PaymentStatus.EXPIRED,
    );
    expect(writer.stage).toHaveBeenCalledTimes(1);
    expect(writer.bookingNotifications).toHaveBeenCalledWith(
      NotificationType.HOLD_EXPIRED,
      expired,
    );
  });
  it('keeps the booking and all its attempts when any attempt was paid', async () => {
    payments.findPayments.mockResolvedValue([
      { ...payment, status: PaymentStatus.PAID },
    ]);
    bookings.lockBooking.mockResolvedValue({
      ...booking,
      holdExpiresAt: new Date(0),
    });
    await service.handleExpiredBookings();
    expect(payments.findPayments).toHaveBeenCalledWith({
      bookingId: booking.id,
      status: PaymentStatus.PAID,
    });
    expect(bookings.updateBookingStatus).not.toHaveBeenCalled();
    expect(payments.updatePaymentStatus).not.toHaveBeenCalled();
    expect(writer.stage).not.toHaveBeenCalled();
  });
  it.each([
    [73, 100, 15, 0],
    [48, 50, 8, 3],
    [23, 0, 0, 7],
  ])(
    'refunds the paid deposit at %s hours',
    async (hours, percentage, amount, ownerShare) => {
      manager.findOneOrFail.mockResolvedValue({ ownerId: 21, name: 'Villa' });
      manager.save.mockResolvedValue({ id: 31 });
      bookings.findBooking.mockResolvedValue(booking);
      bookings.lockBooking.mockResolvedValue({
        ...booking,
        status: BookingStatus.CONFIRMED,
        bookingType: 'HOURLY',
        startTime: new Date(Date.now() + hours * 3600000),
        totalAmount: 100,
      });
      payments.findPayments.mockResolvedValue([
        { ...payment, status: PaymentStatus.PAID },
      ]);
      payments.createAndSaveRefundRequest.mockResolvedValue({ id: 123 });
      bookings.validateBankDetails.mockReturnValue({ bankBin: '970436' });
      const bank = percentage
        ? { bankName: 'Test', accountNumber: '123', accountHolder: 'Fixture' }
        : {};
      await expect(
        service.cancelBooking(
          { bookingCode: booking.bookingCode, ...bank },
          booking.userId,
        ),
      ).resolves.toMatchObject({
        refundAmount: amount,
        refundPercentage: percentage,
        cancellationFee: 15 - amount,
        refundRequestId: percentage ? 123 : null,
        paymentStatus: percentage
          ? PaymentStatus.REFUND_PENDING
          : PaymentStatus.PAID,
      });
      if (ownerShare) {
        expect(manager.save).toHaveBeenCalledTimes(1);
        expect(manager.save).toHaveBeenCalledWith(
          expect.anything(),
          expect.objectContaining({ ownerId: 21, amount: ownerShare }),
        );
      } else {
        expect(manager.save).not.toHaveBeenCalled();
      }
      if (percentage) {
        expect(payments.createAndSaveRefundRequest).toHaveBeenCalledWith(
          expect.objectContaining({
            totalAmount: 15,
            refundAmount: amount,
            bankBin: '970436',
          }),
        );
      } else {
        expect(bookings.validateBankDetails).not.toHaveBeenCalled();
        expect(payments.createAndSaveRefundRequest).not.toHaveBeenCalled();
        expect(payments.updatePaymentStatus).not.toHaveBeenCalled();
      }
    },
  );

  it('closes all unpaid links and rejects a completed booking', async () => {
    bookings.findBooking.mockResolvedValue(booking);
    payments.findPayments.mockResolvedValue([
      { ...payment, payosOrderCode: 7 },
    ]);
    await expect(
      service.cancelBooking(
        { bookingCode: booking.bookingCode },
        booking.userId,
      ),
    ).resolves.toMatchObject({
      paymentStatus: PaymentStatus.CANCELLED,
      refundRequestId: null,
    });
    expect(payos.cancelPaymentLink).toHaveBeenCalledWith(7, expect.any(String));
    bookings.lockBooking.mockResolvedValue({
      ...booking,
      status: BookingStatus.COMPLETED,
    });
    await expect(
      service.cancelBooking(
        { bookingCode: booking.bookingCode },
        booking.userId,
      ),
    ).rejects.toMatchObject({ status: 400 });
  });

  describe('admin cancellation', () => {
    const paid = { ...payment, status: PaymentStatus.PAID };
    const cancel = (status: BookingStatus, changes: object = {}) => {
      bookings.lockBooking.mockResolvedValue({
        ...booking,
        status,
        ...changes,
      });
      return service.cancelByAdmin(booking.id, 4, 'Phòng hỏng');
    };

    beforeEach(() => {
      payments.findPayments.mockResolvedValue([paid]);
      payments.createAndSaveRefundRequest.mockResolvedValue({ id: 123 });
    });

    it.each([
      BookingStatus.CONFIRMED,
      BookingStatus.CHECKED_IN,
      BookingStatus.NO_SHOW,
    ])(
      'refunds everything and shares nothing from status %s',
      async (status) => {
        const past = { endTime: new Date(0) };
        await expect(cancel(status, past)).resolves.toMatchObject({
          refundAmount: 15,
          refundRequestId: 123,
        });
        expect(payments.createAndSaveRefundRequest).toHaveBeenCalledWith(
          expect.objectContaining({
            status: RefundStatus.NEEDS_BANK_INFO,
            refundAmount: 15,
            cancellationFee: 0,
            refundPercentage: 100,
            accountNumber: '',
            bankBin: null,
            needsReview: true,
            adminNote: 'Phòng hỏng',
          }),
        );
        expect(manager.save).not.toHaveBeenCalled();
        expect(manager.update).toHaveBeenCalledWith(
          TBBooking,
          { id: booking.id },
          { cancelledBy: 4, cancelReason: 'Phòng hỏng', noShowState: null },
        );
        for (const userId of [booking.userId, 9])
          expect(writer.stage).toHaveBeenCalledWith(
            [
              expect.objectContaining({
                userId,
                message: expect.stringContaining('Phòng hỏng') as string,
              }),
            ],
            userId,
          );
        expect(emails.stage).toHaveBeenCalledTimes(1);
      },
    );

    it.each([
      { status: BookingStatus.CHECKED_IN },
      { status: BookingStatus.NO_SHOW },
      { status: BookingStatus.CONFIRMED, endTime: new Date(0) },
    ])('skips %j when a place is locked', async (changes) => {
      bookings.lockBooking.mockResolvedValue({
        ...booking,
        endTime: new Date('2099-01-01'),
        ...changes,
      });
      await expect(
        service.cancelByAdmin(booking.id, 4, 'Khóa', true),
      ).rejects.toMatchObject({ status: 409 });
      expect(bookings.updateBookingStatus).not.toHaveBeenCalled();
    });

    it('cancels an unpaid booking without a refund, even when payOS is down', async () => {
      payments.findPayments.mockResolvedValue([
        { ...payment, payosOrderCode: 7 },
      ]);
      payos.cancelPaymentLink.mockRejectedValue(new Error('down'));
      await expect(
        cancel(BookingStatus.PENDING_PAYMENT),
      ).resolves.toMatchObject({ refundAmount: 0, refundRequestId: null });
      expect(payos.cancelPaymentLink).toHaveBeenCalledTimes(1);
      expect(JSON.stringify(writer.stage.mock.calls)).not.toContain('hoàn');
    });

    it.each([
      [BookingStatus.CANCELLED, {}],
      [BookingStatus.COMPLETED, {}],
      [BookingStatus.NO_SHOW, { noShowState: NoShowState.CLOSED }],
    ])('refuses status %s %j', async (status, changes) => {
      await expect(cancel(status, changes)).rejects.toMatchObject({
        status: 409,
      });
      expect(bookings.updateBookingStatus).not.toHaveBeenCalled();
    });
  });

  it('never lets a guest cancel after the stay or once it is a no-show', async () => {
    bookings.findBooking.mockResolvedValue(booking);
    for (const changes of [
      { status: BookingStatus.CONFIRMED, endTime: new Date(Date.now() - 1000) },
      ...Object.values(NoShowState).map((noShowState) => ({
        status: BookingStatus.NO_SHOW,
        noShowState,
      })),
    ]) {
      bookings.lockBooking.mockResolvedValue({ ...booking, ...changes });
      await expect(
        service.cancelBooking({ bookingCode: 'x' }, booking.userId),
      ).rejects.toThrow();
    }
    expect(bookings.updateBookingStatus).not.toHaveBeenCalled();
  });

  it('keeps a long guest reason from breaking the cancellation', async () => {
    bookings.findBooking.mockResolvedValue(booking);
    await service.cancelBooking(
      { bookingCode: 'x', reason: 'a'.repeat(501) },
      booking.userId,
    );
    expect(manager.update).toHaveBeenCalledWith(
      TBBooking,
      { id: booking.id },
      {
        cancelledBy: booking.userId,
        cancelReason: 'a'.repeat(500),
        noShowState: null,
      },
    );
  });

  it('rechecks the locked booking before initiating checkout', async () => {
    bookings.findBooking.mockResolvedValue(booking);
    bookings.lockBooking.mockResolvedValue({
      ...booking,
      status: BookingStatus.CANCELLED,
    });
    await expect(
      service.createCheckout(booking.userId, {
        bookingCode: booking.bookingCode,
      }),
    ).rejects.toMatchObject({ status: 400 });
    expect(bookings.lockBooking).toHaveBeenCalledWith(booking.id);
    expect(bookings.updateBookingStatus).not.toHaveBeenCalled();
  });

  it('fails fast in production without PayOS redirect URLs and never creates a payment lock', async () => {
    const prodService = new BookingProcessService(
      { manager } as unknown as DataSource,
      bookings as unknown as BookingService,
      payments as unknown as PaymentService,
      payos,
      users as unknown as UserService,
      writer as unknown as NotificationWriter,
      events,
      new HoldSlotCacheService(),
      new ConfigService({ NODE_ENV: 'production' }),
      emails as never,
    );

    await expect(
      prodService.createCheckout(booking.userId, {
        bookingCode: booking.bookingCode,
      }),
    ).rejects.toMatchObject({ status: 500 });
    await expect(
      prodService.createCheckout(booking.userId, {
        bookingCode: booking.bookingCode,
      }),
    ).rejects.toMatchObject({ status: 500 });

    expect(bookings.findBooking).not.toHaveBeenCalled();
    expect(bookings.lockBooking).not.toHaveBeenCalled();
    expect(payments.createPayment).not.toHaveBeenCalled();
    expect(payments.savePayment).not.toHaveBeenCalled();
  });

  it('trims whitespace around PayOS redirect URLs', async () => {
    const trimmedService = new BookingProcessService(
      { manager } as unknown as DataSource,
      bookings as unknown as BookingService,
      payments as unknown as PaymentService,
      payos,
      users as unknown as UserService,
      writer as unknown as NotificationWriter,
      events,
      new HoldSlotCacheService(),
      new ConfigService({
        NODE_ENV: 'production',
        PAYOS_RETURN_URL: '  https://stayhub.cmtan.dev/checkout/success  ',
        PAYOS_CANCEL_URL: '  https://stayhub.cmtan.dev/payment/cancelled  ',
      }),
      emails as never,
    );
    bookings.findBooking.mockResolvedValue(booking);
    payments.getBookingDeposit.mockResolvedValue(15);
    const created = { ...payment, amount: 15, checkoutClaimId: 'claim-1' };
    payments.createPayment.mockResolvedValue(created);
    payments.findPayments.mockResolvedValue([created]);
    users.getCurrentUser.mockResolvedValue({ email: 'buyer@example.test' });
    payos.createPaymentLink.mockResolvedValue({
      orderCode: payment.id,
      qrCode: 'fixture',
    });

    await trimmedService.createCheckout(booking.userId, {
      bookingCode: booking.bookingCode,
    });

    expect(payos.createPaymentLink).toHaveBeenCalledWith(
      expect.objectContaining({
        returnUrl: 'https://stayhub.cmtan.dev/checkout/success',
        cancelUrl: 'https://stayhub.cmtan.dev/payment/cancelled',
      }),
    );
  });

  it.each([
    'PAYMENT_GATEWAY_UNAUTHORIZED',
    'PAYMENT_GATEWAY_REJECTED',
  ] as const)(
    'releases the unpaid payment immediately when PayOS rejects with %s',
    async (code) => {
      bookings.findBooking.mockResolvedValue(booking);
      payments.getBookingDeposit.mockResolvedValue(15);
      const created = { ...payment, amount: 15, checkoutClaimId: 'claim-1' };
      payments.createPayment.mockResolvedValue(created);
      payments.findPayments.mockResolvedValue([created]);
      users.getCurrentUser.mockResolvedValue({ email: 'buyer@example.test' });
      payos.createPaymentLink.mockRejectedValue(appError(code));

      await expect(
        service.createCheckout(booking.userId, {
          bookingCode: booking.bookingCode,
        }),
      ).rejects.toMatchObject({
        response: expect.objectContaining({ code }),
      });

      expect(payments.updatePaymentStatus).toHaveBeenCalledWith(
        { id: payment.id },
        PaymentStatus.CANCELLED,
      );
      expect(payments.markLinkClosed).toHaveBeenCalledWith(payment.id);
    },
  );

  it('releases the unpaid payment when PayOS confirms the order was not created', async () => {
    bookings.findBooking.mockResolvedValue(booking);
    payments.getBookingDeposit.mockResolvedValue(15);
    const created = { ...payment, amount: 15, checkoutClaimId: 'claim-1' };
    payments.createPayment.mockResolvedValue(created);
    payments.findPayments.mockResolvedValue([created]);
    users.getCurrentUser.mockResolvedValue({ email: 'buyer@example.test' });
    payos.createPaymentLink.mockRejectedValue(
      appError('PAYMENT_GATEWAY_UNREACHABLE'),
    );
    payos.retrievePaymentLink.mockRejectedValue(
      appError('PAYMENT_GATEWAY_NOT_FOUND'),
    );

    await expect(
      service.createCheckout(booking.userId, {
        bookingCode: booking.bookingCode,
      }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({
        code: 'PAYMENT_GATEWAY_UNREACHABLE',
      }),
    });

    expect(payments.updatePaymentStatus).toHaveBeenCalledWith(
      { id: payment.id },
      PaymentStatus.CANCELLED,
    );
    expect(payments.markLinkClosed).toHaveBeenCalledWith(payment.id);
  });
});
