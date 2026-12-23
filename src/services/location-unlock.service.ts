import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { IsolationLevel, Transactional } from 'typeorm-transactional';
import { NotificationType } from '@/assets/enum/notification.enum';
import {
  GetUnlockRequestsDto,
  toUnlockRequest,
  UnlockRequestDto,
  UnlockRequestsResponseDto,
} from '@/dtos/location-unlock.dto';
import { LocationUnlockRepository } from '@/repositories/location-unlock.repository';
import { NotificationWriter } from '@/services/notification-writer.service';

@Injectable()
export class LocationUnlockService {
  constructor(
    private readonly requests: LocationUnlockRepository,
    private readonly notifications: NotificationWriter,
  ) {}

  @Transactional({ isolationLevel: IsolationLevel.READ_COMMITTED })
  public async ask(
    ownerId: number,
    locationId: number,
    message: string,
  ): Promise<UnlockRequestDto> {
    const location = await this.requests.lockLocation(locationId);
    if (!location) throw new NotFoundException('Không tìm thấy địa điểm');
    if (location.ownerId !== ownerId)
      throw new ForbiddenException('Địa điểm này không phải của bạn');
    await this.requests.assertIsOwner(ownerId);
    if (!location.isLocked)
      throw new ConflictException('Địa điểm này không bị khóa');
    if (await this.requests.hasPending(locationId))
      throw new ConflictException(
        'Bạn đã gửi yêu cầu mở khóa. Vui lòng đợi Quản trị viên xử lý.',
      );
    const request = await this.requests.create(location, message);
    const admins = await this.notifications.activeAdminIds();
    await this.notifications.stage(
      admins.map((userId) => ({
        userId,
        type: NotificationType.LOCATION_UNLOCK_REQUESTED,
        audience: 'cms',
        eventKey: `unlock-request:${request.id}:created`,
        title: 'Yêu cầu mở khóa địa điểm',
        message: `Chủ cơ sở xin mở khóa "${location.name}".`,
      })),
    );
    return toUnlockRequest(request);
  }

  public async getRequests(
    query: GetUnlockRequestsDto,
  ): Promise<UnlockRequestsResponseDto> {
    const [{ rows, meta }, pendingCount] = await Promise.all([
      this.requests.findForAdmin(query),
      this.requests.countPending(),
    ]);
    return {
      data: rows.map((row) => ({
        ...toUnlockRequest(row),
        location: {
          id: row.locationId,
          name: row.locationName,
          isLocked: Boolean(row.isLocked),
          lockReason: row.lockReason,
          lockedAt: row.lockedAt,
        },
        owner: {
          id: row.ownerId,
          fullName: row.fullName,
          email: row.email,
          phoneNumber: row.phoneNumber,
        },
      })),
      meta,
      pendingCount,
    };
  }

  @Transactional({ isolationLevel: IsolationLevel.READ_COMMITTED })
  public async reject(
    id: number,
    adminId: number,
    reason: string,
  ): Promise<UnlockRequestDto> {
    const request = await this.requests.find(id);
    if (!request) throw new NotFoundException('Không tìm thấy yêu cầu mở khóa');
    const location = await this.requests.lockLocation(request.locationId);
    if (!(await this.requests.reject(id, adminId, reason)))
      throw new ConflictException('Yêu cầu này đã được xử lý');
    await this.notifications.stage(
      [
        {
          userId: request.ownerId,
          type: NotificationType.LOCATION_UNLOCK_REJECTED,
          audience: 'cms',
          eventKey: `unlock-request:${id}:rejected`,
          title: 'Yêu cầu mở khóa bị từ chối',
          message: `Địa điểm "${location?.name ?? ''}" vẫn bị khóa. Lý do: ${reason}`,
        },
      ],
      request.ownerId,
    );
    return toUnlockRequest((await this.requests.find(id)) ?? request);
  }
}
