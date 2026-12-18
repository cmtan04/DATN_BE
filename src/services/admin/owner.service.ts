import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Transactional } from 'typeorm-transactional';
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
    return this.userRepository.findOwners(query);
  }

  @Transactional()
  public async updateOwnerStatus(
    role: UserRole,
    userId: number,
    payload: UpdateOwnerStatusRequestDto,
    adminId: number,
  ): Promise<AdminOwnerResponseDto> {
    this.assertAdmin(role);
    const user = await this.userRepository.lockOwnerRequestUser(userId);
    if (!user) throw new NotFoundException('User not found');
    if (Number(user.userRole) === Number(UserRole.ADMIN)) {
      throw new BadRequestException('Cannot update admin owner status');
    }

    const approved = payload.status === 'approved';
    const desired = approved
      ? OwnerRequestStatus.APPROVED
      : OwnerRequestStatus.REJECTED;
    if (user.ownerRequestStatus !== Number(desired)) {
      if (user.ownerRequestStatus !== Number(OwnerRequestStatus.PENDING)) {
        throw new ConflictException(
          'Only a pending owner application can be decided',
        );
      }

      const application = await this.applications.findLatestByUserId(userId);
      if (application) {
        const changed = await this.applications.resolvePending(
          application.id,
          approved
            ? OwnerApplicationStatus.APPROVED
            : OwnerApplicationStatus.REJECTED,
          adminId,
        );
        if (!changed)
          throw new ConflictException(
            'Owner application has already been decided',
          );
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
            eventKey:
              'owner-application:' +
              (application?.id ?? 'legacy:' + userId) +
              ':decided',
            title: approved
              ? 'Hồ sơ Chủ cơ sở đã được duyệt'
              : 'Hồ sơ Chủ cơ sở bị từ chối',
            message: approved
              ? 'Hồ sơ của bạn đã được phê duyệt.'
              : 'Hồ sơ của bạn chưa được phê duyệt.',
          },
        ],
        userId,
      );
    }

    const updated = await this.userRepository.findById(userId);
    if (!updated) throw new NotFoundException('User not found');
    const profile = updated.userProfileId
      ? await this.userRepository.findProfileById(updated.userProfileId)
      : null;
    return this.userRepository.mapToAdminOwnerResponse(updated, profile);
  }

  private assertAdmin(role: UserRole): void {
    if (role !== UserRole.ADMIN)
      throw new ForbiddenException('Only admin can manage owners');
  }
}
