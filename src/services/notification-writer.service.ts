import { Injectable, Logger } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { DataSource, EntityManager } from 'typeorm';
import { runOnTransactionCommit } from 'typeorm-transactional';
import { NotificationType } from '@/assets/enum/notification.enum';
import { UserRole, UserStatus } from '@/assets/enum/user.enum';
import { NotificationResponseDto } from '@/dtos/notification.dto';
import { TBBooking } from '@/entities/booking.entity';
import { TBLocation } from '@/entities/location/location.entity';
import { TBUserDefault } from '@/entities/user/user_default.entity';
import {
  CreateNotificationData,
  NotificationRepository,
} from '@/repositories/notification.repository';

export const NOTIFICATION_PUSH_REQUESTED = 'notifications.push-requested';

@Injectable()
export class NotificationWriter {
  private readonly logger = new Logger(NotificationWriter.name);

  constructor(
    private readonly repository: NotificationRepository,
    private readonly dataSource: DataSource,
    private readonly events: EventEmitter2,
  ) {}

  public async record(
    manager: EntityManager,
    items: CreateNotificationData[],
  ): Promise<NotificationResponseDto[]> {
    const unique = new Map<string, CreateNotificationData>();
    for (const item of items)
      unique.set(item.userId + ':' + item.eventKey, item);
    const ordered = [...unique.values()].sort((a, b) => a.userId - b.userId);
    return this.repository.createMany(manager, ordered);
  }

  public async stage(
    items: CreateNotificationData[],
    pushUserId?: number,
  ): Promise<boolean> {
    const created = await this.record(this.dataSource.manager, items);
    if (created.length)
      runOnTransactionCommit(() => this.publish(created, pushUserId));
    return created.length > 0;
  }

  public publish(
    created: NotificationResponseDto[],
    pushUserId?: number,
  ): void {
    for (const row of created) {
      const events = ['notification.' + row.userId];
      if (row.userId === pushUserId) events.push(NOTIFICATION_PUSH_REQUESTED);
      for (const event of events) {
        void Promise.resolve()
          .then(() => this.events.emitAsync(event, row))
          .catch(() => {
            this.logger.error('Could not dispatch notification ' + row.id);
          });
      }
    }
  }

  public async activeAdminIds(): Promise<number[]> {
    const admins = await this.dataSource.manager.find(TBUserDefault, {
      select: { id: true },
      where: {
        userRole: UserRole.ADMIN,
        status: UserStatus.ACTIVE,
        isEmailVerified: true,
      },
    });
    return admins.map((admin) => admin.id);
  }

  public async stageOwnerApplication(applicationId: number): Promise<void> {
    const recipients = await this.activeAdminIds();
    await this.stage(
      recipients.map((userId) => ({
        userId,
        type: NotificationType.OWNER_APPLICATION_SUBMITTED,
        audience: 'cms',
        eventKey: 'owner-application:' + applicationId + ':submitted',
        title: 'Yêu cầu đăng ký Chủ cơ sở mới',
        message: 'Một hồ sơ đăng ký làm Chủ cơ sở đang chờ duyệt.',
      })),
    );
  }

  public async bookingNotifications(
    type:
      | NotificationType.BOOKING_CREATED
      | NotificationType.BOOKING_CANCELLED
      | NotificationType.HOLD_EXPIRED,
    booking: Pick<TBBooking, 'id' | 'userId' | 'locationId' | 'bookingCode'>,
    manager: EntityManager = this.dataSource.manager,
    refundRequested = false,
  ): Promise<CreateNotificationData[]> {
    const labels = {
      [NotificationType.BOOKING_CREATED]: [
        'created',
        'Đặt phòng đã được tạo',
        'Chỗ đang được giữ để thanh toán.',
      ],
      [NotificationType.BOOKING_CANCELLED]: [
        'cancelled',
        'Đặt phòng đã bị hủy',
        refundRequested
          ? 'Đơn đã hủy. Yêu cầu hoàn tiền đang chờ xử lý.'
          : 'Đơn đặt phòng của bạn đã được hủy.',
      ],
      [NotificationType.HOLD_EXPIRED]: [
        'expired',
        'Đặt phòng đã hết hạn',
        'Thời hạn giữ chỗ để thanh toán đã kết thúc.',
      ],
    };
    const [transition, title, message] = labels[type];
    const eventKey = 'booking:' + booking.id + ':' + transition;
    const items: CreateNotificationData[] = [
      {
        userId: booking.userId,
        type,
        eventKey,
        title,
        message,
        bookingCode: booking.bookingCode,
        audience: 'client',
      },
    ];
    const location = await manager.findOne(TBLocation, {
      select: { ownerId: true },
      where: { id: booking.locationId },
    });
    if (location?.ownerId && location.ownerId !== booking.userId) {
      items.push({
        userId: location.ownerId,
        type,
        eventKey,
        title: 'Lịch cơ sở đã thay đổi',
        message: 'Có thay đổi trong lịch đặt phòng của cơ sở.',
        audience: 'cms',
      });
    }
    return items;
  }
}
