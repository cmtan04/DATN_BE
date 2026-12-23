import { Injectable } from '@nestjs/common';
import { IsolationLevel, Transactional } from 'typeorm-transactional';
import { NotificationType } from '@/assets/enum/notification.enum';
import {
  OwnerApplicationStatus,
  OwnerRequestStatus,
  UserRole,
} from '@/assets/enum/user.enum';
import { UserRepository } from '@/repositories/user.repository';
import { OwnerApplicationRepository } from '@/repositories/owner-application.repository';
import { NotificationWriter } from '@/services/notification-writer.service';
import {
  AdminOwnerListQueryDto,
  AdminOwnerListResponseDto,
  AdminOwnerResponseDto,
  UpdateOwnerStatusRequestDto,
} from '@/dtos/admin/owner.dto';
import { appError } from '@common/errors/app-error';

@Injectable()
export class OwnerService {
  constructor(
    private readonly userRepository: UserRepository,
    private readonly applications: OwnerApplicationRepository,
    private readonly notifications: NotificationWriter,
  ) {}

  public async getOwners(
    role: UserRole,
    query: AdminOwnerListQueryDto,
  ): Promise<AdminOwnerListResponseDto> {
    this.assertAdmin(role);
    const list = await this.userRepository.findOwners(query);
    const userIds = list.data.map((item) => item.id);
    const appMap = await this.applications.findLatestByUserIds(userIds);
    return {
      ...list,
      data: list.data.map((item) => {
        const app = appMap.get(item.id);
        return {
          ...item,
          application: app
            ? {
                id: app.id,
                businessName: app.businessName,
                businessAddress: app.businessAddress,
                identityDocUrl: app.identityDocUrl ?? null,
                description: app.description ?? null,
                status: app.status,
                rejectReason: app.rejectReason ?? null,
                reviewedBy: app.reviewedBy ?? null,
                reviewedAt: app.reviewedAt ?? null,
              }
            : null,
        };
      }),
    };
  }

  @Transactional({ isolationLevel: IsolationLevel.READ_COMMITTED })
  public async updateOwnerStatus(
    role: UserRole,
    userId: number,
    payload: UpdateOwnerStatusRequestDto,
    adminId: number,
  ): Promise<AdminOwnerResponseDto> {
    this.assertAdmin(role);
    const user = await this.userRepository.lockOwnerRequestUser(userId);
    if (!user) throw appError('USER_NOT_FOUND');
    if (Number(user.userRole) === Number(UserRole.ADMIN)) {
      throw appError('OWNER_ADMIN_STATUS_FIXED');
    }

    const approved = payload.status === 'approved';
    if (!approved && !payload.rejectReason?.trim()) {
      throw appError('OWNER_REJECT_REASON_REQUIRED');
    }
    const desired = approved
      ? OwnerRequestStatus.APPROVED
      : OwnerRequestStatus.REJECTED;
    if (user.ownerRequestStatus !== Number(desired)) {
      if (user.ownerRequestStatus !== Number(OwnerRequestStatus.PENDING)) {
        throw appError('OWNER_APPLICATION_NOT_PENDING');
      }

      const application = await this.applications.findLatestByUserId(userId);
      if (application) {
        const changed = await this.applications.resolvePending(
          application.id,
          approved
            ? OwnerApplicationStatus.APPROVED
            : OwnerApplicationStatus.REJECTED,
          adminId,
          payload.rejectReason?.trim() ?? null,
        );
        if (!changed) throw appError('OWNER_APPLICATION_DECIDED');
      }

      await this.userRepository.updateOwnerRequest(userId, {
        ownerRequestStatus: desired,
        userRole: approved ? UserRole.OWNER : UserRole.USER,
      });
      await this.notifications.stage(
        [
          {
            userId,
            type: NotificationType.OWNER_APPLICATION_DECIDED,
            audience: 'client',
            eventKey:
              'owner-application:' +
              (application?.id ?? 'legacy:' + userId) +
              ':decided',
            title: approved
              ? 'Hồ sơ Chủ cơ sở đã được duyệt'
              : 'Hồ sơ Chủ cơ sở bị từ chối',
            message: approved
              ? 'Hồ sơ của bạn đã được phê duyệt.'
              : `Hồ sơ của bạn chưa được phê duyệt. Lý do: ${payload.rejectReason?.trim() ?? ''}`,
          },
        ],
        userId,
      );
    }

    const updated = await this.userRepository.findById(userId);
    if (!updated) throw appError('USER_NOT_FOUND');
    const profile = updated.userProfileId
      ? await this.userRepository.findProfileById(updated.userProfileId)
      : null;
    const latestApp = await this.applications.findLatestByUserId(userId);
    return {
      ...this.userRepository.mapToAdminOwnerResponse(updated, profile),
      application: latestApp
        ? {
            id: latestApp.id,
            businessName: latestApp.businessName,
            businessAddress: latestApp.businessAddress,
            identityDocUrl: latestApp.identityDocUrl ?? null,
            description: latestApp.description ?? null,
            status: latestApp.status,
            rejectReason: latestApp.rejectReason ?? null,
            reviewedBy: latestApp.reviewedBy ?? null,
            reviewedAt: latestApp.reviewedAt ?? null,
          }
        : null,
    };
  }

  private assertAdmin(role: UserRole): void {
    if (role !== UserRole.ADMIN) throw appError('OWNER_ADMIN_ONLY');
  }
}
