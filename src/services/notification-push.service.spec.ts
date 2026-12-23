import { Logger } from '@nestjs/common';
import { NotificationType } from '@/assets/enum/notification.enum';
import { NotificationRepository } from '@/repositories/notification.repository';
import {
  FcmNotificationGateway,
  NotificationPushService,
} from './notification-push.service';

describe('NotificationPushService', () => {
  const device = {
    id: 12,
    userId: 5,
    registrationVersion: 4,
    token: 'test-target-token',
  };
  const notification = {
    id: 77,
    userId: 5,
    type: NotificationType.PAYMENT_SUCCEEDED,
    title: 'Thanh toán thành công',
    message: 'Đặt phòng của bạn đã được xác nhận.',
    bookingCode: 'ABC123' as string | null,
    locationId: null as number | null,
    isRead: false,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  const devices = {
    listFcmRecipients: jest.fn(),
    findActiveFcmRegistration: jest.fn(),
    disableFcmRegistration: jest.fn(),
  };
  const gateway = { isEnabled: jest.fn(), send: jest.fn() };
  const service = new NotificationPushService(
    devices as unknown as NotificationRepository,
    gateway as unknown as FcmNotificationGateway,
  );

  beforeEach(() => {
    jest.resetAllMocks();
    gateway.isEnabled.mockReturnValue(true);
    devices.listFcmRecipients.mockResolvedValue([device]);
    devices.findActiveFcmRegistration.mockResolvedValue(device);
  });

  it('sends the stored text and the target, only for the approved event types', async () => {
    await service.dispatch(notification);
    expect(gateway.send).toHaveBeenCalledWith({
      token: device.token,
      notification: {
        title: 'Thanh toán thành công',
        body: 'Đặt phòng của bạn đã được xác nhận.',
      },
      android: { priority: 'high', notification: { channelId: 'default' } },
      data: {
        notificationId: '77',
        type: NotificationType.PAYMENT_SUCCEEDED,
        bookingCode: 'ABC123',
      },
    });
    await service.dispatch({
      ...notification,
      type: NotificationType.REVIEW_REPLIED,
    });
    expect(gateway.send).toHaveBeenCalledTimes(1);
  });

  const sent = () =>
    (
      gateway.send.mock.calls as [
        {
          notification: { title: string; body: string };
          data: Record<string, string>;
        },
      ][]
    )[0][0];

  it.each([
    NotificationType.PAYMENT_SUCCEEDED,
    NotificationType.HOLD_EXPIRED,
    NotificationType.BOOKING_CANCELLED,
    NotificationType.OWNER_APPLICATION_DECIDED,
    NotificationType.BOOKING_CHECKED_IN,
    NotificationType.BOOKING_COMPLETED,
    NotificationType.REFUND_DECIDED,
    NotificationType.REFUND_BANK_INFO_REQUIRED,
    NotificationType.BOOKING_NO_SHOW,
    NotificationType.NO_SHOW_DECIDED,
    NotificationType.QUESTION_ANSWERED,
    NotificationType.LOCATION_UNLOCK_REJECTED,
  ])('pushes the real text of %s', async (type) => {
    await service.dispatch({ ...notification, type });
    expect(gateway.send).toHaveBeenCalledTimes(1);
    expect(sent().notification).toEqual({
      title: notification.title,
      body: notification.message,
    });
  });

  it.each([
    NotificationType.OWNER_PAYOUT,
    NotificationType.BANK_ACCOUNT_CHANGED,
  ])('keeps the bank details of %s inside the app', async (type) => {
    await service.dispatch({
      ...notification,
      type,
      message: '500000 VND đã được chuyển tới Vietcombank ****6789.',
    });
    expect(sent().notification).toEqual({
      title: notification.title,
      body: 'Mở ứng dụng để xem chi tiết.',
    });
  });

  it('shortens a long text without breaking a character', async () => {
    await service.dispatch({
      ...notification,
      message: 'ắ'.repeat(499) + '🏡' + 'b'.repeat(100),
    });
    expect(sent().notification.body).toBe('ắ'.repeat(499) + '🏡');
  });

  it('sends the place as text and leaves out an empty target', async () => {
    await service.dispatch({
      ...notification,
      type: NotificationType.QUESTION_ANSWERED,
      bookingCode: null,
      locationId: 4,
    });
    expect(sent().data).toEqual({
      notificationId: '77',
      type: NotificationType.QUESTION_ANSWERED,
      locationId: '4',
    });
  });

  it('never logs the text, the booking or the token', async () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    gateway.send.mockRejectedValue(new Error('down'));
    await service.dispatch(notification);
    expect(warn).toHaveBeenCalledTimes(1);
    const line = JSON.stringify(warn.mock.calls);
    for (const secret of [
      notification.title,
      notification.message,
      'ABC123',
      device.token,
    ])
      expect(line).not.toContain(secret);
    warn.mockRestore();
  });

  it('avoids dispatch when re-registration invalidated the pre-send lookup', async () => {
    devices.findActiveFcmRegistration.mockResolvedValue(null);
    await service.dispatch(notification);
    expect(gateway.send).not.toHaveBeenCalled();
  });

  it('uses the exact generation on permanent error and retains tokens on transient errors', async () => {
    gateway.send
      .mockRejectedValueOnce({
        code: 'messaging/registration-token-not-registered',
      })
      .mockRejectedValueOnce({ code: 'messaging/invalid-argument' })
      .mockRejectedValueOnce({ code: 'messaging/server-unavailable' });
    await service.dispatch(notification);
    await service.dispatch(notification);
    await service.dispatch(notification);
    expect(devices.disableFcmRegistration).toHaveBeenCalledTimes(1);
    expect(devices.disableFcmRegistration).toHaveBeenCalledWith(device);
  });

  it('does not use credentials or query devices when push is disabled', async () => {
    gateway.isEnabled.mockReturnValue(false);
    await service.dispatch(notification);
    expect(devices.listFcmRecipients).not.toHaveBeenCalled();
    expect(gateway.send).not.toHaveBeenCalled();
  });
});
