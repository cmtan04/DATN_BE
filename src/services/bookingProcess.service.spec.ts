import { EventEmitter2 } from '@nestjs/event-emitter';
import { DataSource } from 'typeorm';
import { runOnTransactionCommit } from 'typeorm-transactional';
import { NotificationType } from '@/assets/enum/notification.enum';
import { BookingStatus, PaymentStatus } from '@/assets/enum/payment.enum';
import { BookingProcessService } from './bookingProcess.service';
import { BookingService } from './booking.service';
import { NotificationWriter } from './notification-writer.service';
import { PaymentService } from './payment.service';
import { PayOSService } from './payos.service';
import { UserService } from './user.service';

jest.mock('@/utils/nanoID.util', () => ({
  generateCode: () => 'TEST-BOOKING',
}));

jest.mock('typeorm-transactional', () => ({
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
  };
  const payment = {
    id: 7,
    bookingId: booking.id,
    status: PaymentStatus.UNPAID,
  };
  const bookings = {
    findBooking: jest.fn(),
    lockBooking: jest.fn(),
    updateBookingStatus: jest.fn(),
    restoreBookingAvailabilities: jest.fn(),
    findExpiredBookings: jest.fn(),
  };
  const payments = {
    findPaymentByOrderCode: jest.fn(),
    findWebhookEvent: jest.fn(),
    createAndSaveWebhookEvent: jest.fn(),
    createPayment: jest.fn(),
    savePayment: jest.fn(),
    getBookingDeposit: jest.fn(),
    updatePaymentCheckoutDetails: jest.fn(),
    updatePaymentStatus: jest.fn(),
    emitPaymentEvent: jest.fn(),
  };
  const repo = { findOneByOrFail: jest.fn(), exists: jest.fn() };
  const payos = { verifyWebhook: jest.fn(), createPaymentLink: jest.fn() };
  const users = { getCurrentUser: jest.fn() };
  const writer = {
    stage: jest.fn(),
    bookingNotifications: jest.fn(),
  };
  const events = new EventEmitter2();
  const service = new BookingProcessService(
    { manager: {}, getRepository: () => repo } as unknown as DataSource,
    bookings as unknown as BookingService,
    payments as unknown as PaymentService,
    payos as unknown as PayOSService,
    users as unknown as UserService,
    writer as unknown as NotificationWriter,
    events,
  );
  const webhook = { desc: 'fixture' } as Parameters<
    BookingProcessService['handleWebhook']
  >[0];

  beforeEach(() => {
    jest.resetAllMocks();
    events.removeAllListeners();
    bookings.lockBooking.mockResolvedValue(booking);
    bookings.findExpiredBookings.mockResolvedValue([booking]);
    payments.findPaymentByOrderCode.mockResolvedValue(payment);
    payments.findWebhookEvent.mockResolvedValue(null);
    repo.findOneByOrFail.mockResolvedValue(payment);
    repo.exists.mockResolvedValue(false);
    payos.verifyWebhook.mockResolvedValue({
      orderCode: 723,
      transactionDateTime: '2026-12-17T12:05:00Z',
      code: '00',
    });
    writer.stage.mockResolvedValue(true);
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
      undefined,
    );
    expect(writer.stage).toHaveBeenCalledWith(
      [
        expect.objectContaining({
          type: NotificationType.PAYMENT_SUCCEEDED,
          userId: booking.userId,
          eventKey: 'payment:7:succeeded',
        }),
      ],
      booking.userId,
    );
    expect(payments.emitPaymentEvent).toHaveBeenCalledWith(
      payment.id,
      expect.objectContaining({ bookingStatus: BookingStatus.CONFIRMED }),
    );
    expect(onEmail).not.toHaveBeenCalled();
    const [[commit]] = jest.mocked(runOnTransactionCommit).mock.calls;
    commit();
    await new Promise<void>((resolve) => setImmediate(resolve));
    expect(onEmail).toHaveBeenCalledTimes(1);
  });

  it.each([BookingStatus.CANCELLED, BookingStatus.CONFIRMED])(
    'records a verified late success for reconciliation without changing booking status %s',
    async (status) => {
      bookings.lockBooking.mockResolvedValue({
        ...booking,
        status,
      });
      await service.handleWebhook(webhook);
      expect(payments.createAndSaveWebhookEvent).toHaveBeenCalledWith(
        '723_2026-12-17T12:05:00Z',
        'verified_late_payment_requires_reconciliation',
      );
      expect(bookings.updateBookingStatus).not.toHaveBeenCalled();
      expect(payments.updatePaymentStatus).not.toHaveBeenCalled();
      expect(writer.stage).not.toHaveBeenCalled();
      expect(payments.emitPaymentEvent).not.toHaveBeenCalled();
    },
  );

  it('persists the order code before PayOS can send the first webhook', async () => {
    bookings.findBooking.mockResolvedValue(booking);
    payments.getBookingDeposit.mockResolvedValue(15);
    payments.createPayment.mockResolvedValue({ ...payment, amount: 15 });
    users.getCurrentUser.mockResolvedValue({ email: 'buyer@example.test' });
    payos.createPaymentLink.mockImplementation(async () => {
      expect(payments.savePayment).toHaveBeenCalledWith(
        expect.objectContaining({ id: payment.id, payosOrderCode: payment.id }),
      );
      return { orderCode: payment.id, qrCode: 'fixture' };
    });
    await service.createCheckout(booking.userId, {
      bookingCode: booking.bookingCode,
    });
    expect(payments.updatePaymentCheckoutDetails).toHaveBeenCalledWith(
      payment.id,
      payment.id,
      'fixture',
    );
  });

  it('does not fan out or update statuses for a repeated provider event', async () => {
    payments.findWebhookEvent.mockResolvedValue({ id: 6 });
    await expect(service.handleWebhook(webhook)).resolves.toEqual({
      message: 'Webhook already processed',
    });
    expect(payments.createAndSaveWebhookEvent).not.toHaveBeenCalled();
    expect(payments.updatePaymentStatus).not.toHaveBeenCalled();
    expect(writer.stage).not.toHaveBeenCalled();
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

  it('skips a locked or already-cancelled order without restoring availability twice', async () => {
    bookings.findExpiredBookings.mockResolvedValue([booking, booking, booking]);
    bookings.lockBooking
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(booking)
      .mockResolvedValueOnce({ ...booking, status: BookingStatus.CANCELLED });
    await service.handleExpiredBookings();
    expect(bookings.lockBooking).toHaveBeenCalledTimes(3);
    expect(bookings.lockBooking).toHaveBeenCalledWith(booking.id, true);
    expect(bookings.restoreBookingAvailabilities).toHaveBeenCalledTimes(1);
    expect(payments.updatePaymentStatus).toHaveBeenCalledWith(
      { bookingId: booking.id, status: PaymentStatus.UNPAID },
      PaymentStatus.EXPIRED,
    );
    expect(writer.stage).toHaveBeenCalledTimes(1);
    expect(writer.bookingNotifications).toHaveBeenCalledWith(
      NotificationType.HOLD_EXPIRED,
      booking,
    );
  });
  it('keeps the booking and all its attempts when any attempt was paid', async () => {
    repo.exists.mockResolvedValue(true);
    await service.handleExpiredBookings();
    expect(repo.exists).toHaveBeenCalledWith({
      where: { bookingId: booking.id, status: PaymentStatus.PAID },
    });
    expect(bookings.updateBookingStatus).not.toHaveBeenCalled();
    expect(payments.updatePaymentStatus).not.toHaveBeenCalled();
    expect(writer.stage).not.toHaveBeenCalled();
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
});
