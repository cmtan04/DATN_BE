import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  DeviceTokenResponseDto,
  NotificationResponseDto,
} from '@/dtos/notification.dto';
import { TBNotification } from '@/entities/notifications.entity';
import {
  DevicePlatform,
  TBUserDeviceToken,
} from '@/entities/user_device_token.entity';

export interface CreateNotificationData {
  userId: number;
  title: string;
  message: string;
}

export interface UpsertDeviceTokenData {
  userId: number;
  token: string;
  platform: DevicePlatform;
}

@Injectable()
export class NotificationRepository {
  @InjectRepository(TBNotification)
  private readonly notification: Repository<TBNotification>;

  @InjectRepository(TBUserDeviceToken)
  private readonly deviceToken: Repository<TBUserDeviceToken>;

  public async createMany(
    items: CreateNotificationData[],
  ): Promise<NotificationResponseDto[]> {
    if (!items.length) {
      return [];
    }

    const notifications = await this.notification.save(
      items.map((item) => this.notification.create(item)),
    );

    return notifications.map((notification) => this.mapResponse(notification));
  }

  public async findByUserId(
    userId: number,
  ): Promise<NotificationResponseDto[]> {
    const notifications = await this.notification.find({
      where: { userId },
      order: { createdAt: 'DESC' },
    });

    return notifications.map((notification) => this.mapResponse(notification));
  }

  public async findById(id: number): Promise<TBNotification | null> {
    return await this.notification.findOne({ where: { id } });
  }

  public async markRead(id: number): Promise<void> {
    await this.notification.update(id, { isRead: true });
  }

  public async upsertDeviceToken(
    data: UpsertDeviceTokenData,
  ): Promise<DeviceTokenResponseDto> {
    const existing = await this.deviceToken.findOne({
      where: { token: data.token },
      withDeleted: true,
    });

    const entity = existing
      ? Object.assign(existing, {
          userId: data.userId,
          platform: data.platform,
          deletedAt: undefined,
        })
      : this.deviceToken.create(data);

    const saved = await this.deviceToken.save(entity);

    return {
      id: saved.id,
      userId: saved.userId,
      token: saved.token,
      platform: saved.platform,
      createdAt: saved.createdAt,
      updatedAt: saved.updatedAt,
    };
  }

  public mapResponse(notification: TBNotification): NotificationResponseDto {
    return {
      id: notification.id,
      title: notification.title,
      message: notification.message,
      userId: notification.userId,
      isRead: notification.isRead,
      createdAt: notification.createdAt,
      updatedAt: notification.updatedAt,
    };
  }
}
