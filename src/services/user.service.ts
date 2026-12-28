import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Transactional } from 'typeorm-transactional';
import { UpdateCurrentUserRequestDto, User } from '@/dtos/user/user.dto';
import { OwnerRequestDto } from '@/dtos/user/ownerRequest.dto';
import {
  UpdateUserProfileData,
  UserRepository,
} from '@/repositories/user.repository';
import { OwnerApplicationRepository } from '@/repositories/owner-application.repository';
import { OwnerRequestStatus, UserRole } from '@assets/enum/user.enum';
import { AuthService } from './auth.service';
import { ChangePasswordDto } from '@/dtos/auth/changePassword.dto';

import { NotificationWriter } from '@/services/notification-writer.service';
import { appError } from '@common/errors/app-error';

@Injectable()
export class UserService {
  constructor(
    private readonly userRepository: UserRepository,
    private readonly ownerApplicationRepository: OwnerApplicationRepository,
    private readonly authService: AuthService,
    private readonly eventEmitter: EventEmitter2,
    private readonly notificationWriter: NotificationWriter,
  ) {}

  public async getCurrentUser(userId: number): Promise<User> {
    const { user, profile } = await this.getUserAndProfile(userId);
    return this.userRepository.mapToCurrentUserResponse(user, profile);
  }

  public async updateCurrentUser(
    userId: number,
    payload: UpdateCurrentUserRequestDto,
  ): Promise<User> {
    const { user, profile } = await this.getUserAndProfile(userId);

    const updateData = this.normalizeUpdatePayload(payload);
    await this.userRepository.updateProfile(profile.id, updateData);

    return await this.getCurrentUser(user.id);
  }

  public async submitOwnerRequest(
    userId: number,
    payload: OwnerRequestDto,
  ): Promise<User> {
    const { user, profile } = await this.getUserAndProfile(userId);
    const ownerRequestStatus =
      user.ownerRequestStatus ?? Number(OwnerRequestStatus.NONE);

    if (user.userRole === Number(UserRole.ADMIN)) {
      throw appError('OWNER_ADMIN_CANNOT_APPLY');
    }

    if (
      user.userRole === Number(UserRole.OWNER) ||
      ownerRequestStatus === Number(OwnerRequestStatus.APPROVED)
    ) {
      throw appError('OWNER_ALREADY_APPROVED');
    }

    const existingActive =
      await this.ownerApplicationRepository.findActiveByUserId(user.id);
    if (
      existingActive ||
      ownerRequestStatus === Number(OwnerRequestStatus.PENDING)
    ) {
      throw appError('OWNER_APPLICATION_ACTIVE');
    }

    const application = await this.persistOwnerRequest(user.id, payload);

    this.eventEmitter.emit('owner-application.submitted', {
      userId: user.id,
      applicationId: application.id,
      requesterName: profile.fullName || payload.businessName || user.email,
    });

    return await this.getCurrentUser(user.id);
  }

  @Transactional()
  private async persistOwnerRequest(userId: number, payload: OwnerRequestDto) {
    const user = await this.userRepository.lockOwnerRequestUser(userId);
    if (!user) throw appError('USER_NOT_FOUND');
    if (
      user.userRole !== Number(UserRole.USER) ||
      user.ownerRequestStatus === Number(OwnerRequestStatus.PENDING) ||
      user.ownerRequestStatus === Number(OwnerRequestStatus.APPROVED)
    ) {
      throw appError('OWNER_APPLICATION_ACTIVE');
    }

    const application = await this.ownerApplicationRepository.createAndSave({
      userId,
      businessName: payload.businessName,
      businessAddress: payload.businessAddress,
      identityDocUrl: payload.identityDocUrl ?? null,
      description: payload.description ?? null,
    });

    await this.userRepository.updateOwnerRequest(userId, {
      ownerRequestStatus: OwnerRequestStatus.PENDING,
      userRole: UserRole.USER,
    });

    await this.notificationWriter.stageOwnerApplication(application.id);
    return application;
  }

  private async getUserAndProfile(userId: number) {
    const user = await this.userRepository.findById(userId);
    if (!user) {
      throw appError('USER_NOT_FOUND');
    }

    const profile = user.userProfileId
      ? await this.userRepository.findProfileById(user.userProfileId)
      : null;

    if (!profile) {
      throw appError('USER_PROFILE_NOT_FOUND');
    }

    return { user, profile };
  }

  private normalizeUpdatePayload(
    payload: UpdateCurrentUserRequestDto,
  ): UpdateUserProfileData {
    const updateData: UpdateUserProfileData = {};

    if (payload.fullName !== undefined) {
      updateData.fullName = payload.fullName;
    }

    if (payload.phoneNumber !== undefined) {
      updateData.phoneNumber = payload.phoneNumber;
    }

    if (payload.avatarUrl !== undefined) {
      updateData.avatarUrl = payload.avatarUrl;
    }

    if (Object.keys(updateData).length === 0) {
      throw appError('USER_NOTHING_TO_UPDATE');
    }

    return updateData;
  }

  public async changePassword(
    changePasswordDto: ChangePasswordDto,
    userId: number,
  ) {
    return await this.authService.changePassword(changePasswordDto, userId);
  }
}
