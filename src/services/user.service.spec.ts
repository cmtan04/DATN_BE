jest.mock('typeorm-transactional', () => ({
  Transactional: () => () => undefined,
}));

import { BadRequestException, ConflictException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { NotificationWriter } from '@/services/notification-writer.service';
import { UserService } from './user.service';
import { UserRepository } from '@/repositories/user.repository';
import { OwnerApplicationRepository } from '@/repositories/owner-application.repository';
import { AuthService } from './auth.service';
import { OtpService } from './OTP.service';
import { TBUserDefault } from '@/entities/user/user_default.entity';
import { TBUserProfile } from '@/entities/user/user_profile.entity';
import { TBOwnerApplication } from '@/entities/user/owner_application.entity';
import {
  OtpPurpose,
  OwnerRequestStatus,
  UserRole,
  UserStatus,
} from '@/assets/enum/user.enum';

describe('UserService', () => {
  let service: UserService;
  let userRepo: jest.Mocked<UserRepository>;
  let ownerAppRepo: jest.Mocked<OwnerApplicationRepository>;
  let authService: jest.Mocked<AuthService>;
  let otpService: jest.Mocked<OtpService>;
  let eventEmitter: EventEmitter2;

  beforeEach(() => {
    userRepo = {
      findById: jest.fn(),
      findProfileById: jest.fn(),
      updateProfile: jest.fn(),
      updateOwnerRequest: jest.fn(),
      mapToCurrentUserResponse: jest.fn((u, p) => ({
        id: u.id,
        email: u.email,
        userRole: u.userRole,
        status: u.status,
        ownerRequestStatus: u.ownerRequestStatus,
        profile: {
          fullName: p.fullName,
          phoneNumber: p.phoneNumber,
          avatarUrl: p.avatarUrl ?? undefined,
        },
      })),
    } as unknown as jest.Mocked<UserRepository>;

    ownerAppRepo = {
      findActiveByUserId: jest.fn(),
      createAndSave: jest.fn(),
    } as unknown as jest.Mocked<OwnerApplicationRepository>;

    authService = {
      changePassword: jest.fn(),
    } as unknown as jest.Mocked<AuthService>;

    otpService = {
      consumeVerificationForEmail: jest.fn(),
    } as unknown as jest.Mocked<OtpService>;

    eventEmitter = new EventEmitter2();
    jest.spyOn(eventEmitter, 'emit');

    userRepo.lockOwnerRequestUser = jest.fn((id: number) =>
      userRepo.findById(id),
    );

    service = new UserService(
      userRepo,
      ownerAppRepo,
      authService,
      otpService,
      eventEmitter,
      { stageOwnerApplication: jest.fn() } as unknown as NotificationWriter,
    );
  });

  it('updates fullName, phoneNumber, and avatarUrl', async () => {
    const user = {
      id: 1,
      email: 'u@test.com',
      userRole: UserRole.USER,
      status: UserStatus.ACTIVE,
      ownerRequestStatus: OwnerRequestStatus.NONE,
      userProfileId: 10,
    } as TBUserDefault;
    const profile = {
      id: 10,
      fullName: 'Old',
      phoneNumber: '0911111111',
      avatarUrl: null,
    } as TBUserProfile;

    userRepo.findById.mockResolvedValue(user);
    userRepo.findProfileById.mockResolvedValue(profile);

    await service.updateCurrentUser(1, {
      fullName: 'New Name',
      phoneNumber: '0987654321',
      avatarUrl: 'https://cdn.example.com/a.png',
    });

    expect(userRepo.updateProfile).toHaveBeenCalledWith(10, {
      fullName: 'New Name',
      phoneNumber: '0987654321',
      avatarUrl: 'https://cdn.example.com/a.png',
    });
  });

  it('rejects empty profile update payload', async () => {
    userRepo.findById.mockResolvedValue({
      id: 1,
      userProfileId: 10,
    } as TBUserDefault);
    userRepo.findProfileById.mockResolvedValue({ id: 10 } as TBUserProfile);

    await expect(service.updateCurrentUser(1, {})).rejects.toThrow(
      BadRequestException,
    );
  });

  it('submitOwnerRequest verifies OWN OTP, saves application, updates status, and emits event', async () => {
    const user = {
      id: 5,
      email: 'cust@test.com',
      userRole: UserRole.USER,
      status: UserStatus.ACTIVE,
      ownerRequestStatus: OwnerRequestStatus.NONE,
      userProfileId: 50,
    } as TBUserDefault;
    const profile = {
      id: 50,
      fullName: 'Khach Hang',
      phoneNumber: '0912345678',
    } as TBUserProfile;

    userRepo.findById.mockResolvedValue(user);
    userRepo.findProfileById.mockResolvedValue(profile);
    ownerAppRepo.findActiveByUserId.mockResolvedValue(null);
    ownerAppRepo.createAndSave.mockResolvedValue({
      id: 99,
    } as TBOwnerApplication);

    await service.submitOwnerRequest(5, {
      businessName: 'StayHub Home',
      businessAddress: '100 Cau Giay',
      verificationToken: 'verif-token',
    });

    expect(otpService.consumeVerificationForEmail).toHaveBeenCalledWith({
      email: 'cust@test.com',
      purpose: OtpPurpose.OWN,
      verificationToken: 'verif-token',
      otp: undefined,
    });
    expect(userRepo.updateOwnerRequest).toHaveBeenCalledWith(5, {
      ownerRequestStatus: OwnerRequestStatus.PENDING,
      userRole: UserRole.USER,
    });
    expect(eventEmitter.emit).toHaveBeenCalledWith(
      'owner-application.submitted',
      expect.objectContaining({ userId: 5, applicationId: 99 }),
    );
  });

  it('submitOwnerRequest rejects duplicate pending application with ConflictException', async () => {
    userRepo.findById.mockResolvedValue({
      id: 5,
      userRole: UserRole.USER,
      ownerRequestStatus: OwnerRequestStatus.PENDING,
      userProfileId: 50,
    } as TBUserDefault);
    userRepo.findProfileById.mockResolvedValue({ id: 50 } as TBUserProfile);
    ownerAppRepo.findActiveByUserId.mockResolvedValue({
      id: 12,
    } as TBOwnerApplication);

    await expect(
      service.submitOwnerRequest(5, {
        businessName: 'StayHub Home',
        businessAddress: '100 Cau Giay',
        otp: '123456',
      }),
    ).rejects.toThrow(ConflictException);
  });
});
