import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OnEvent } from '@nestjs/event-emitter';
import { applicationDefault, getApps, initializeApp } from 'firebase-admin/app';
import { getMessaging, Message } from 'firebase-admin/messaging';
import { NotificationType } from '@/assets/enum/notification.enum';
import { NotificationResponseDto } from '@/dtos/notification.dto';
import { NotificationRepository } from '@/repositories/notification.repository';
import { NOTIFICATION_PUSH_REQUESTED } from './notification-writer.service';

const firebaseApp = 'stayhub-uc02-notifications';
const pushTypes = new Set([
  NotificationType.PAYMENT_SUCCEEDED,
  NotificationType.HOLD_EXPIRED,
  NotificationType.BOOKING_CANCELLED,
  NotificationType.OWNER_APPLICATION_DECIDED,
  NotificationType.BOOKING_CHECKED_IN,
  NotificationType.BOOKING_COMPLETED,
  NotificationType.REFUND_DECIDED,
  NotificationType.OWNER_PAYOUT,
  NotificationType.BANK_ACCOUNT_CHANGED,
  NotificationType.REFUND_BANK_INFO_REQUIRED,
  NotificationType.BOOKING_NO_SHOW,
  NotificationType.NO_SHOW_DECIDED,
  NotificationType.QUESTION_ANSWERED,
  NotificationType.LOCATION_UNLOCK_REJECTED,
]);
/** Their text names a bank and an account: not for a lock screen. */
const privateTypes = new Set([
  NotificationType.OWNER_PAYOUT,
  NotificationType.BANK_ACCOUNT_CHANGED,
]);
/** FCM refuses messages over 4096 bytes. */
const MAX_BODY_LENGTH = 500;

const pushBody = ({ type, message }: NotificationResponseDto): string =>
  privateTypes.has(type)
    ? 'Mở ứng dụng để xem chi tiết.'
    : [...message].slice(0, MAX_BODY_LENGTH).join('');

@Injectable()
export class FcmNotificationGateway {
  constructor(private readonly config: ConfigService) {}

  public isEnabled(): boolean {
    return this.config.get<string>('UC02_FCM_ENABLED') === 'true';
  }

  public async send(message: Message): Promise<string> {
    const app =
      getApps().find((candidate) => candidate.name === firebaseApp) ??
      initializeApp({ credential: applicationDefault() }, firebaseApp);
    return getMessaging(app).send(message);
  }
}

@Injectable()
export class NotificationPushService {
  private readonly logger = new Logger(NotificationPushService.name);

  constructor(
    private readonly devices: NotificationRepository,
    private readonly gateway: FcmNotificationGateway,
  ) {}

  @OnEvent(NOTIFICATION_PUSH_REQUESTED, { async: true })
  public async dispatch(notification: NotificationResponseDto): Promise<void> {
    if (!this.gateway.isEnabled() || !pushTypes.has(notification.type)) return;

    const candidates = await this.devices.listFcmRecipients(
      notification.userId,
    );
    for (const candidate of candidates) {
      const registration =
        await this.devices.findActiveFcmRegistration(candidate);
      if (!registration) continue;
      try {
        await this.gateway.send({
          token: registration.token,
          notification: {
            title: notification.title,
            body: pushBody(notification),
          },
          // The mobile app creates this channel.
          android: { priority: 'high', notification: { channelId: 'default' } },
          data: {
            notificationId: String(notification.id),
            type: notification.type,
            ...(notification.bookingCode && {
              bookingCode: notification.bookingCode,
            }),
            ...(notification.locationId && {
              locationId: String(notification.locationId),
            }),
          },
        });
      } catch (error) {
        if (this.isInvalidRegistration(error)) {
          try {
            await this.devices.disableFcmRegistration(registration);
          } catch {
            this.logger.warn(
              'Could not deactivate push registration ' + registration.id,
            );
          }
        } else {
          this.logger.warn(
            'Could not send push for notification ' + notification.id,
          );
        }
      }
    }
  }

  private isInvalidRegistration(error: unknown): boolean {
    if (typeof error !== 'object' || error === null || !('code' in error))
      return false;
    return (
      error.code === 'messaging/registration-token-not-registered' ||
      error.code === 'messaging/invalid-registration-token'
    );
  }
}
