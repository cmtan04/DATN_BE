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
  MarkAllReadResponseDto,
  NotificationListResponseDto,
  NotificationResponseDto,
  RegisterDeviceTokenDto,
} from '@/dtos/notification.dto';
import {
  NOTIFICATION_PAGE_SIZE,
  NotificationRepository,
} from '@/repositories/notification.repository';

@Injectable()
export class NotificationService {
  constructor(
    private readonly notificationRepository: NotificationRepository,
  ) {}

  public async getCurrentUserNotifications(
    userId: number,
    audience: TokenAudience,
    includeUnreadCount = false,
    page = 1,
  ): Promise<NotificationResponseDto[] | NotificationListResponseDto> {
    const items = await this.notificationRepository.findByUserId(
      userId,
      audience,
      page,
    );
    if (!includeUnreadCount) return items;
    const hasAll = page === 1 && items.length < NOTIFICATION_PAGE_SIZE;
    return {
      items,
      unreadCount: hasAll
        ? items.filter((item) => !item.isRead).length
        : await this.notificationRepository.countUnread(userId, audience),
    };
  }

  public async markCurrentUserNotificationRead(
    userId: number,
    notificationId: number,
    audience: TokenAudience,
  ): Promise<NotificationResponseDto> {
    const notification =
      await this.notificationRepository.findById(notificationId);
    this.assertOwnNotification(notification, userId);
    if (notification.audience && notification.audience !== audience)
      throw new NotFoundException('Notification not found');
    if (notification.isRead) {
      return this.notificationRepository.mapResponse(notification);
    }

    await this.notificationRepository.markRead(notificationId, userId);
    const updated = await this.notificationRepository.findById(notificationId);
    this.assertOwnNotification(updated, userId);
    return this.notificationRepository.mapResponse(updated);
  }

  public async markAllCurrentUserNotificationsRead(
    userId: number,
    audience: TokenAudience,
  ): Promise<MarkAllReadResponseDto> {
    return {
      updated: await this.notificationRepository.markAllRead(userId, audience),
    };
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
