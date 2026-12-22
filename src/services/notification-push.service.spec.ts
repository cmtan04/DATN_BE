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
    title: 'Personal title',
    message: 'Private details',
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

  it('uses a generic payload only for the approved event types', async () => {
    await service.dispatch(notification);
    expect(gateway.send).toHaveBeenCalledWith({
      token: device.token,
      notification: { title: 'StayHub', body: 'Bạn có thông báo mới.' },
      data: { notificationId: '77', type: NotificationType.PAYMENT_SUCCEEDED },
    });
    await service.dispatch({
      ...notification,
      type: NotificationType.REVIEW_REPLIED,
    });
    expect(gateway.send).toHaveBeenCalledTimes(1);
  });

  it.each([
    NotificationType.BOOKING_CHECKED_IN,
    NotificationType.BOOKING_COMPLETED,
    NotificationType.REFUND_DECIDED,
    NotificationType.OWNER_PAYOUT,
    NotificationType.BANK_ACCOUNT_CHANGED,
    NotificationType.REFUND_BANK_INFO_REQUIRED,
  ])('pushes %s', async (type) => {
    await service.dispatch({ ...notification, type });
    expect(gateway.send).toHaveBeenCalledTimes(1);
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
