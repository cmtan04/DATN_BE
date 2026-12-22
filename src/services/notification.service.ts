import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { UserRole } from '@/assets/enum/user.enum';
import { TokenAudience } from '@/common/decorators/audience.decorator';
import {
  DeviceTokenResponseDto,
  NotificationListResponseDto,
  NotificationResponseDto,
  RegisterDeviceTokenDto,
} from '@/dtos/notification.dto';
import { NotificationRepository } from '@/repositories/notification.repository';

@Injectable()
export class NotificationService {
  constructor(
    private readonly notificationRepository: NotificationRepository,
  ) {}

  public async getCurrentUserNotifications(
    userId: number,
    includeUnreadCount = false,
  ): Promise<NotificationResponseDto[] | NotificationListResponseDto> {
    const items = await this.notificationRepository.findByUserId(userId);
    return includeUnreadCount
      ? { items, unreadCount: items.filter((item) => !item.isRead).length }
      : items;
  }

  public async markCurrentUserNotificationRead(
    userId: number,
    notificationId: number,
  ): Promise<NotificationResponseDto> {
    const notification =
      await this.notificationRepository.findById(notificationId);
    this.assertOwnNotification(notification, userId);
    if (notification.isRead) {
      return this.notificationRepository.mapResponse(notification);
    }

    await this.notificationRepository.markRead(notificationId, userId);
    const updated = await this.notificationRepository.findById(notificationId);
    this.assertOwnNotification(updated, userId);
    return this.notificationRepository.mapResponse(updated);
  }

  private assertOwnNotification(
    notification: { userId: number } | null,
    userId: number,
  ): asserts notification is { userId: number } {
    if (!notification) throw new NotFoundException('Notification not found');
    if (notification.userId !== userId)
      throw new ForbiddenException('Cannot update this notification');
  }

  public async registerDeviceToken(
    userId: number,
    dto: RegisterDeviceTokenDto,
    audience: TokenAudience | undefined,
    role: UserRole,
  ): Promise<DeviceTokenResponseDto> {
    const provider = dto.provider ?? 'legacy';
    if (provider === 'fcm') {
      if (dto.platform === 'web') {
        throw new BadRequestException(
          'FCM registration requires a mobile platform',
        );
      }
      if (
        audience !== 'client' ||
        ![UserRole.USER, UserRole.OWNER].includes(role)
      ) {
        throw new ForbiddenException(
          'FCM registration requires a client session',
        );
      }
    }
    return this.notificationRepository.upsertDeviceToken({
      userId,
      token: dto.token,
      platform: dto.platform,
      provider,
    });
  }
}
