import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, IsNull, QueryFailedError, Repository } from 'typeorm';
import { NotificationType } from '@/assets/enum/notification.enum';
import type { TokenAudience } from '@/common/decorators/audience.decorator';
import {
  DeviceTokenResponseDto,
  NotificationResponseDto,
} from '@/dtos/notification.dto';
import { TBNotification } from '@/entities/notifications.entity';
import {
  DevicePlatform,
  DevicePushProvider,
  TBUserDeviceToken,
} from '@/entities/user_device_token.entity';

export interface CreateNotificationData {
  userId: number;
  title: string;
  message: string;
  type: NotificationType;
  eventKey: string;
  /** Only for the guest who made the booking: others cannot open it. */
  bookingCode?: string | null;
  locationId?: number;
  /** null shows it on both sides. */
  audience: TokenAudience | null;
}

export const NOTIFICATION_PAGE_SIZE = 100;

const visibleTo = (
  audience: TokenAudience,
  where: {
    userId: number;
    isRead?: boolean;
    deletedAt?: ReturnType<typeof IsNull>;
  },
) => [
  { ...where, audience },
  { ...where, audience: IsNull() },
];

export interface UpsertDeviceTokenData {
  userId: number;
  token: string;
  platform: DevicePlatform;
  provider: DevicePushProvider;
}

export type DeviceRegistration = Pick<
  TBUserDeviceToken,
  'id' | 'userId' | 'registrationVersion'
>;

@Injectable()
export class NotificationRepository {
  constructor(
    @InjectRepository(TBNotification)
    private readonly notification: Repository<TBNotification>,
    @InjectRepository(TBUserDeviceToken)
    private readonly deviceToken: Repository<TBUserDeviceToken>,
  ) {}

  public async createMany(
    manager: EntityManager,
    items: CreateNotificationData[],
  ): Promise<NotificationResponseDto[]> {
    const repository = manager.getRepository(TBNotification);
    const created: NotificationResponseDto[] = [];
    for (const item of items) {
      try {
        await repository.insert({ ...item });
      } catch (error) {
        if (this.isDuplicateEvent(error)) continue;
        throw error;
      }
      const row = await repository.findOneByOrFail({
        userId: item.userId,
        eventKey: item.eventKey,
      });
      created.push(this.mapResponse(row));
    }
    return created;
  }

  private isDuplicateEvent(error: unknown): boolean {
    if (!(error instanceof QueryFailedError)) return false;
    const details: unknown = error.driverError;
    return (
      typeof details === 'object' &&
      details !== null &&
      'code' in details &&
      details.code === 'ER_DUP_ENTRY' &&
      'sqlMessage' in details &&
      typeof details.sqlMessage === 'string' &&
      /for key ['`](?:[^'`]+\.)?UQ_NOTIFICATION_USER_EVENT['`]/i.test(
        details.sqlMessage,
      )
    );
  }

  public async findByUserId(
    userId: number,
    audience: TokenAudience,
    page = 1,
  ): Promise<NotificationResponseDto[]> {
    const rows = await this.notification.find({
      where: visibleTo(audience, { userId }),
      order: { createdAt: 'DESC', id: 'DESC' },
      skip: (page - 1) * NOTIFICATION_PAGE_SIZE,
      take: NOTIFICATION_PAGE_SIZE,
    });
    return rows.map((row) => this.mapResponse(row));
  }

  public async countUnread(
    userId: number,
    audience: TokenAudience,
  ): Promise<number> {
    return this.notification.count({
      where: visibleTo(audience, { userId, isRead: false }),
    });
  }

  public async findById(id: number): Promise<TBNotification | null> {
    return this.notification.findOne({ where: { id } });
  }

  public async markRead(id: number, userId: number): Promise<void> {
    await this.notification.update(
      { id, userId, isRead: false, deletedAt: IsNull() },
      { isRead: true },
    );
  }

  public async markAllRead(
    userId: number,
    audience: TokenAudience,
  ): Promise<number> {
    const { affected } = await this.notification.update(
      // Unlike find(), update() does not skip deleted rows by itself.
      visibleTo(audience, { userId, isRead: false, deletedAt: IsNull() }),
      { isRead: true },
    );
    return affected ?? 0;
  }

  public async upsertDeviceToken(
    data: UpsertDeviceTokenData,
  ): Promise<DeviceTokenResponseDto> {
    return this.deviceToken.manager.transaction(async (manager) => {
      await manager.query(
        'INSERT INTO tb_user_device_token (userId, token, platform, provider) VALUES (?, ?, ?, ?) ' +
          'ON DUPLICATE KEY UPDATE userId = VALUES(userId), platform = VALUES(platform), ' +
          'provider = VALUES(provider), deletedAt = NULL, ' +
          'registrationVersion = tb_user_device_token.registrationVersion + 1',
        [data.userId, data.token, data.platform, data.provider],
      );
      const row = await manager
        .getRepository(TBUserDeviceToken)
        .findOneByOrFail({ token: data.token });
      const response = {
        id: row.id,
        userId: row.userId,
        platform: row.platform,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
      };
      return row.provider === 'fcm'
        ? { ...response, provider: 'fcm' }
        : { ...response, token: row.token };
    });
  }

  public async removeDeviceToken(userId: number, token: string): Promise<void> {
    await this.deviceToken.update(
      { userId, token, deletedAt: IsNull() },
      { deletedAt: new Date() },
    );
  }

  public async listFcmRecipients(userId: number): Promise<TBUserDeviceToken[]> {
    return this.deviceToken.find({
      where: [
        { userId, provider: 'fcm', platform: 'android' },
        { userId, provider: 'fcm', platform: 'ios' },
      ],
    });
  }

  public async findActiveFcmRegistration(
    registration: DeviceRegistration,
  ): Promise<TBUserDeviceToken | null> {
    return this.deviceToken.findOneBy({
      id: registration.id,
      userId: registration.userId,
      registrationVersion: registration.registrationVersion,
      provider: 'fcm',
      deletedAt: IsNull(),
    });
  }

  public async disableFcmRegistration(
    registration: DeviceRegistration,
  ): Promise<void> {
    await this.deviceToken.update(
      {
        id: registration.id,
        userId: registration.userId,
        registrationVersion: registration.registrationVersion,
        provider: 'fcm',
        deletedAt: IsNull(),
      },
      { deletedAt: new Date() },
    );
  }

  public mapResponse(row: TBNotification): NotificationResponseDto {
    return {
      id: row.id,
      title: row.title,
      message: row.message,
      userId: row.userId,
      isRead: row.isRead,
      type: row.type ?? NotificationType.GENERAL,
      bookingCode: row.bookingCode ?? null,
      locationId: row.locationId ?? null,
      audience: row.audience ?? null,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }
}
