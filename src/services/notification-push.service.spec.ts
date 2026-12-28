import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  applicationDefault,
  cert,
  getApps,
  initializeApp,
} from 'firebase-admin/app';
import { getMessaging } from 'firebase-admin/messaging';
import { NotificationType } from '@/assets/enum/notification.enum';
import { NotificationRepository } from '@/repositories/notification.repository';
import {
  FcmNotificationGateway,
  NotificationPushService,
} from './notification-push.service';

jest.mock('firebase-admin/app', () => ({
  applicationDefault: jest.fn(() => ({ type: 'adc' })),
  cert: jest.fn((account: unknown) => ({ type: 'cert', account })),
  getApps: jest.fn(() => []),
  initializeApp: jest.fn((options: unknown, name: string) => ({
    name,
    options,
  })),
}));

jest.mock('firebase-admin/messaging', () => ({
  getMessaging: jest.fn(() => ({
    send: jest.fn().mockResolvedValue('msg-id-1'),
  })),
}));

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
    audience: 'client' as 'client' | 'cms' | null,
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
  ])('pushes the real text of %s', async (type) => {
    await service.dispatch({ ...notification, type });
    expect(gateway.send).toHaveBeenCalledTimes(1);
    expect(sent().notification).toEqual({
      title: notification.title,
      body: notification.message,
    });
  });

  it('never pushes what belongs to the CMS', async () => {
    for (const type of Object.values(NotificationType))
      await service.dispatch({ ...notification, type, audience: 'cms' });
    expect(devices.listFcmRecipients).not.toHaveBeenCalled();
    expect(gateway.send).not.toHaveBeenCalled();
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

describe('FcmNotificationGateway', () => {
  const sampleMessage = {
    token: 'device-token',
    notification: { title: 't', body: 'b' },
  };
  const mockSend = jest.fn().mockResolvedValue('msg-id-1');
  const mockApplicationDefault = applicationDefault as jest.Mock;
  const mockCert = cert as jest.Mock;
  const mockGetApps = getApps as jest.Mock;
  const mockInitializeApp = initializeApp as jest.Mock;
  const mockGetMessaging = getMessaging as jest.Mock;

  beforeEach(() => {
    jest.clearAllMocks();
    mockSend.mockResolvedValue('msg-id-1');
    mockGetApps.mockReturnValue([]);
    mockGetMessaging.mockReturnValue({ send: mockSend });
    mockApplicationDefault.mockReturnValue({ type: 'adc' });
    mockCert.mockImplementation((account: unknown) => ({
      type: 'cert',
      account,
    }));
    mockInitializeApp.mockImplementation((options: unknown, name: string) => ({
      name,
      options,
    }));
  });

  const makeGateway = (values: Record<string, string | undefined>) =>
    new FcmNotificationGateway({
      get: jest.fn((key: string) => values[key]),
    } as unknown as ConfigService);

  it('decodes STAYHUB_FCM_CREDENTIALS_BASE64 in memory via cert()', async () => {
    const serviceAccount = {
      project_id: 'demo',
      client_email: 'a@b.iam.gserviceaccount.com',
      private_key: 'pem',
    };
    const encoded = Buffer.from(
      JSON.stringify(serviceAccount),
      'utf8',
    ).toString('base64');

    const gateway = makeGateway({ STAYHUB_FCM_CREDENTIALS_BASE64: encoded });
    await expect(gateway.send(sampleMessage)).resolves.toBe('msg-id-1');

    expect(mockCert).toHaveBeenCalledWith(serviceAccount);
    expect(mockApplicationDefault).not.toHaveBeenCalled();
    expect(mockInitializeApp).toHaveBeenCalledWith(
      { credential: { type: 'cert', account: serviceAccount } },
      'stayhub-uc02-notifications',
    );
    expect(mockSend).toHaveBeenCalledWith(sampleMessage);
  });

  it('falls back to applicationDefault() when STAYHUB_FCM_CREDENTIALS_BASE64 is missing or blank', async () => {
    for (const value of [undefined, '   ']) {
      jest.clearAllMocks();
      mockGetApps.mockReturnValue([]);
      const gateway = makeGateway({ STAYHUB_FCM_CREDENTIALS_BASE64: value });
      await gateway.send(sampleMessage);

      expect(mockApplicationDefault).toHaveBeenCalledTimes(1);
      expect(mockCert).not.toHaveBeenCalled();
      expect(mockInitializeApp).toHaveBeenCalledWith(
        { credential: { type: 'adc' } },
        'stayhub-uc02-notifications',
      );
    }
  });

  it('reuses existing Firebase app without initializing credentials again', async () => {
    const existingApp = { name: 'stayhub-uc02-notifications' };
    mockGetApps.mockReturnValue([existingApp]);
    const gateway = makeGateway({
      STAYHUB_FCM_CREDENTIALS_BASE64: 'invalid-should-not-be-read',
    });

    await expect(gateway.send(sampleMessage)).resolves.toBe('msg-id-1');
    expect(mockInitializeApp).not.toHaveBeenCalled();
    expect(mockCert).not.toHaveBeenCalled();
    expect(mockApplicationDefault).not.toHaveBeenCalled();
    expect(mockGetMessaging).toHaveBeenCalledWith(existingApp);
  });
});
