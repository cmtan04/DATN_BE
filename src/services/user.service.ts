import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Transactional } from 'typeorm-transactional';
import { UpdateCurrentUserRequestDto, User } from '@/dtos/user/user.dto';
import { OwnerRequestDto } from '@/dtos/user/ownerRequest.dto';
import {
  UpdateUserProfileData,
  UserRepository,
} from '@/repositories/user.repository';
import { OwnerApplicationRepository } from '@/repositories/owner-application.repository';
import {
  OtpPurpose,
  OwnerRequestStatus,
  UserRole,
} from '@assets/enum/user.enum';
import { AuthService } from './auth.service';
import { OtpService } from './OTP.service';
import { ChangePasswordDto } from '@/dtos/auth/changePassword.dto';

import { NotificationWriter } from '@/services/notification-writer.service';

@Injectable()
export class UserService {
  constructor(
    private readonly userRepository: UserRepository,
    private readonly ownerApplicationRepository: OwnerApplicationRepository,
    private readonly authService: AuthService,
    private readonly otpService: OtpService,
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
      throw new BadRequestException('Admin cannot apply to become owner');
    }

    if (
      user.userRole === Number(UserRole.OWNER) ||
      ownerRequestStatus === Number(OwnerRequestStatus.APPROVED)
    ) {
      throw new ConflictException('Account is already an approved owner');
    }

    const existingActive =
      await this.ownerApplicationRepository.findActiveByUserId(user.id);
    if (
      existingActive ||
      ownerRequestStatus === Number(OwnerRequestStatus.PENDING)
    ) {
      throw new ConflictException(
        'An active owner application is already pending or approved',
      );
    }

    const application = await this.persistOwnerRequest(
      user.id,
      user.email,
      payload,
    );

    this.eventEmitter.emit('owner-application.submitted', {
      userId: user.id,
      applicationId: application.id,
      requesterName: profile.fullName || payload.businessName || user.email,
    });

    return await this.getCurrentUser(user.id);
  }

  @Transactional()
  private async persistOwnerRequest(
    userId: number,
    email: string,
    payload: OwnerRequestDto,
  ) {
    const user = await this.userRepository.lockOwnerRequestUser(userId);
    if (!user) throw new NotFoundException('User not found');
    if (
      user.userRole !== Number(UserRole.USER) ||
      user.ownerRequestStatus === Number(OwnerRequestStatus.PENDING) ||
      user.ownerRequestStatus === Number(OwnerRequestStatus.APPROVED)
    ) {
      throw new ConflictException(
        'An active owner application is already pending or approved',
      );
    }
    await this.otpService.consumeVerificationForEmail({
      email,
      purpose: OtpPurpose.OWN,
      verificationToken: payload.verificationToken,
      otp: payload.otp,
    });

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
      throw new NotFoundException('User not found');
    }

    const profile = user.userProfileId
      ? await this.userRepository.findProfileById(user.userProfileId)
      : null;

    if (!profile) {
      throw new NotFoundException('User profile not found');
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
      throw new BadRequestException('Missing profile update information');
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
