jest.mock('typeorm-transactional', () => ({
  IsolationLevel: {},
  Transactional: () => () => undefined,
}));

import {
  BadRequestException,
  ConflictException,
  Logger,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { Repository } from 'typeorm';
import { NotificationRepository } from '@/repositories/notification.repository';
import { AccountUnlockService } from '@/services/account-unlock.service';
import { NotificationWriter } from '@/services/notification-writer.service';
import { AuthService } from './auth.service';
import { AuthRepository } from '@/repositories/auth.repository';
import { OwnerApplicationRepository } from '@/repositories/owner-application.repository';
import { OtpService } from './OTP.service';
import { TBUserDefault } from '@/entities/user/user_default.entity';
import { TBTokenBlacklist } from '@/entities/token_blacklist.entity';
import { TBOwnerApplication } from '@/entities/user/owner_application.entity';
import {
  OtpPurpose,
  OwnerRequestStatus,
  UserRole,
  UserStatus,
} from '@/assets/enum/user.enum';

describe('AuthService', () => {
  let service: AuthService;
  const describeLock = jest.fn();
  const ask = jest.fn();
  let authRepo: jest.Mocked<AuthRepository>;
  let ownerAppRepo: jest.Mocked<OwnerApplicationRepository>;
  let notificationRepo: jest.Mocked<NotificationRepository>;
  let jwtService: jest.Mocked<JwtService>;
  let configService: jest.Mocked<ConfigService>;
  let otpService: jest.Mocked<OtpService>;
  let eventEmitter: EventEmitter2;
  let blacklistRepo: jest.Mocked<Repository<TBTokenBlacklist>>;
  let orIgnoreMock: jest.Mock;

  beforeEach(() => {
    authRepo = {
      findByEmail: jest.fn(),
      findById: jest.fn(),
      createUser: jest.fn(),
      updateUnverifiedUser: jest.fn(),
      findCurrentPassword: jest.fn(),
      changePassword: jest.fn(),
      pingDatabase: jest.fn(),
    } as unknown as jest.Mocked<AuthRepository>;

    ownerAppRepo = {
      findActiveByUserId: jest.fn(),
      createAndSave: jest.fn(),
    } as unknown as jest.Mocked<OwnerApplicationRepository>;

    notificationRepo = {
      removeDeviceToken: jest.fn(),
    } as unknown as jest.Mocked<NotificationRepository>;

    jwtService = {
      sign: jest.fn().mockReturnValue('signed-jwt'),
      verify: jest.fn(),
    } as unknown as jest.Mocked<JwtService>;

    configService = {
      getOrThrow: jest.fn().mockReturnValue('refresh-secret'),
      get: jest.fn().mockReturnValue('secret'),
    } as unknown as jest.Mocked<ConfigService>;

    otpService = {
      sendOtp: jest.fn().mockResolvedValue({ success: true, message: 'ok' }),
      hasLiveCode: jest.fn().mockResolvedValue(false),
      verifyOtp: jest.fn(),
      consumeVerificationForEmail: jest.fn(),
      getEmailFromToken: jest.fn(),
      deleteOldOtps: jest.fn(),
    } as unknown as jest.Mocked<OtpService>;

    describeLock.mockReset();
    ask.mockReset();
    eventEmitter = new EventEmitter2();
    jest.spyOn(eventEmitter, 'emit');

    orIgnoreMock = jest.fn().mockReturnValue({ execute: jest.fn() });
    const valuesMock = jest.fn().mockReturnValue({ orIgnore: orIgnoreMock });
    const intoMock = jest.fn().mockReturnValue({ values: valuesMock });
    const insertMock = jest.fn().mockReturnValue({ into: intoMock });
    blacklistRepo = {
      count: jest.fn().mockResolvedValue(0),
      delete: jest.fn(),
      createQueryBuilder: jest.fn().mockReturnValue({ insert: insertMock }),
    } as unknown as jest.Mocked<Repository<TBTokenBlacklist>>;

    service = new AuthService(
      authRepo,
      ownerAppRepo,
      jwtService,
      configService,
      otpService,
      eventEmitter,
      blacklistRepo,
      { stageOwnerApplication: jest.fn() } as unknown as NotificationWriter,
      notificationRepo,
      { describeLock, ask } as unknown as AccountUnlockService,
    );
  });

  it('signUp creates unverified user and sends REG OTP', async () => {
    authRepo.findByEmail.mockResolvedValue(null);

    await service.signUp({
      email: 'new@test.com',
      password: 'Password1',
      fullName: 'New User',
      phoneNumber: '0912345678',
    });

    expect(authRepo.createUser).toHaveBeenCalledWith(
      expect.objectContaining({
        email: 'new@test.com',
        isEmailVerified: false,
      }),
      expect.objectContaining({ fullName: 'New User' }),
    );
    expect(otpService.sendOtp).toHaveBeenCalledWith(
      'new@test.com',
      OtpPurpose.REG,
    );
  });

  it('signUp rejects already verified email with ConflictException', async () => {
    authRepo.findByEmail.mockResolvedValue({
      id: 1,
      isEmailVerified: true,
    } as TBUserDefault);

    await expect(
      service.signUp({
        email: 'dup@test.com',
        password: 'Password1',
        fullName: 'Dup',
        phoneNumber: '0912345678',
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('signUp cannot swap the password while a mailed code could confirm it', async () => {
    const signUp = (password: string) =>
      service.signUp({
        email: 'new@test.com',
        password,
        fullName: 'New User',
        phoneNumber: '0912345678',
      });
    authRepo.findByEmail.mockResolvedValue({
      id: 1,
      isEmailVerified: false,
      password: await bcrypt.hash('Password1', 4),
    } as TBUserDefault);
    authRepo.updateUnverifiedUser.mockResolvedValue(true);
    otpService.hasLiveCode.mockResolvedValue(true);

    await expect(signUp('Password2')).rejects.toThrow(ConflictException);
    expect(authRepo.updateUnverifiedUser).not.toHaveBeenCalled();
    expect(otpService.sendOtp).not.toHaveBeenCalled();

    await signUp('Password1');
    expect(otpService.sendOtp).toHaveBeenCalledTimes(1);

    otpService.hasLiveCode.mockResolvedValue(false);
    await signUp('Password2');
    expect(authRepo.updateUnverifiedUser).toHaveBeenCalledTimes(2);

    // Verified between the lookup and the update.
    authRepo.updateUnverifiedUser.mockResolvedValue(false);
    await expect(signUp('Password2')).rejects.toThrow(ConflictException);
    expect(authRepo.updateUnverifiedUser).toHaveBeenCalledTimes(3);

    // Too many codes: no mail goes out, so the password must stay as well.
    otpService.sendOtp.mockRejectedValueOnce(new Error('too many'));
    await expect(signUp('Password2')).rejects.toThrow('too many');
    expect(authRepo.updateUnverifiedUser).toHaveBeenCalledTimes(3);
  });

  it('logs why a correct sign-in could not be completed', async () => {
    const log = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    const failure = new Error('JWT_REFRESH_SECRET is missing');
    jest.spyOn(jwtService, 'sign').mockImplementation(() => {
      throw failure;
    });
    authRepo.findByEmail.mockResolvedValue({
      id: 1,
      email: 'u@test.com',
      password: await bcrypt.hash('Password1', 4),
      status: UserStatus.ACTIVE,
      userRole: UserRole.USER,
      isEmailVerified: true,
    } as TBUserDefault);
    await expect(
      service.signIn({ email: 'u@test.com', password: 'Password1' }),
    ).rejects.toMatchObject({ status: 401 });
    expect(log).toHaveBeenCalledWith(failure);
    log.mockRestore();
  });

  it('signIn blocks unverified email, blocked user, ADMIN on client, USER on cms, and defaults omitted audience to client', async () => {
    const hash = await bcrypt.hash('Password1', 4);

    authRepo.findByEmail.mockResolvedValue({
      id: 1,
      email: 'u@test.com',
      password: hash,
      status: UserStatus.ACTIVE,
      userRole: UserRole.USER,
      isEmailVerified: false,
    } as TBUserDefault);
    await expect(
      service.signIn({ email: 'u@test.com', password: 'Password1' }),
    ).rejects.toThrow(UnauthorizedException);

    authRepo.findByEmail.mockResolvedValue({
      id: 1,
      email: 'u@test.com',
      password: hash,
      status: UserStatus.BLOCKED,
      userRole: UserRole.USER,
      isEmailVerified: true,
    } as TBUserDefault);
    await expect(
      service.signIn({ email: 'u@test.com', password: 'Password1' }),
    ).rejects.toThrow('Tài khoản đã bị khóa');
    expect(describeLock).toHaveBeenCalledTimes(1);

    authRepo.findByEmail.mockResolvedValue({
      id: 2,
      email: 'admin@test.com',
      password: hash,
      status: UserStatus.ACTIVE,
      userRole: UserRole.ADMIN,
      isEmailVerified: true,
    } as TBUserDefault);
    await expect(
      service.signIn({ email: 'admin@test.com', password: 'Password1' }),
    ).rejects.toThrow(ForbiddenException);

    authRepo.findByEmail.mockResolvedValue({
      id: 1,
      email: 'u@test.com',
      password: hash,
      status: UserStatus.ACTIVE,
      userRole: UserRole.USER,
      isEmailVerified: true,
    } as TBUserDefault);
    await expect(
      service.signIn({
        email: 'u@test.com',
        password: 'Password1',
        audience: 'cms',
      }),
    ).rejects.toThrow(ForbiddenException);

    const tokens = await service.signIn({
      email: 'u@test.com',
      password: 'Password1',
      rememberMe: false,
    });
    expect(tokens.refreshToken).toBeDefined();
    expect(jwtService.sign).toHaveBeenCalledWith(
      expect.objectContaining({ aud: 'client' }),
      expect.any(Object),
    );
  });

  it('explains a block only after the right password on a verified email', async () => {
    const lock = { reason: 'Spam', lockedAt: null, unlockRequest: null };
    describeLock.mockResolvedValue(lock);
    const blocked = {
      id: 1,
      email: 'u@test.com',
      password: await bcrypt.hash('Password1', 4),
      status: UserStatus.BLOCKED,
      isEmailVerified: true,
    } as TBUserDefault;
    const failure = async (password: string, isEmailVerified = true) => {
      authRepo.findByEmail.mockResolvedValue({ ...blocked, isEmailVerified });
      const error = await service
        .signIn({ email: 'u@test.com', password })
        .then(
          () => null,
          (reason: UnauthorizedException) => reason,
        );
      return error?.getResponse();
    };
    expect(await failure('Password1')).toMatchObject({
      code: 'AUTH_ACCOUNT_BLOCKED',
      lock,
    });
    expect(await failure('Password1', false)).not.toHaveProperty('lock');
    expect(await failure('Wrong1')).toMatchObject({
      code: 'AUTH_INVALID_CREDENTIALS',
    });
    expect(describeLock).toHaveBeenCalledTimes(1);

    const payload = { email: 'u@test.com', message: 'Xin' };
    await expect(
      service.requestUnlock({ ...payload, password: 'Wrong1' }),
    ).rejects.toThrow(UnauthorizedException);
    authRepo.findByEmail.mockResolvedValue({
      ...blocked,
      isEmailVerified: false,
    });
    await expect(
      service.requestUnlock({ ...payload, password: 'Password1' }),
    ).rejects.toMatchObject({ response: { code: 'AUTH_EMAIL_NOT_VERIFIED' } });
    expect(ask).not.toHaveBeenCalled();
    authRepo.findByEmail.mockResolvedValue(blocked);
    await service.requestUnlock({ ...payload, password: 'Password1' });
    expect(ask).toHaveBeenCalledWith(1, 'Xin');
  });

  it('refreshToken preserves cms audience', async () => {
    jwtService.verify.mockReturnValue({
      sub: 3,
      type: 'refresh',
      jti: 'ref-jti',
      aud: 'cms',
    });
    authRepo.findById.mockResolvedValue({
      id: 3,
      email: 'owner@test.com',
      status: UserStatus.ACTIVE,
      userRole: UserRole.OWNER,
      isEmailVerified: true,
    } as TBUserDefault);

    await service.refreshToken('refresh-tok');

    expect(jwtService.sign).toHaveBeenCalledWith(
      expect.objectContaining({ aud: 'cms' }),
      expect.any(Object),
    );
  });

  it('logout verifies expired token idempotently and emits session.revoked', async () => {
    jwtService.verify.mockReturnValue({
      sub: 9,
      jti: 'jti-9',
      exp: Math.floor(Date.now() / 1000) - 60,
    });

    await service.logout('expired-access-token', 'refresh-token', ' phone ');

    expect(notificationRepo.removeDeviceToken).toHaveBeenCalledWith(9, 'phone');

    expect(orIgnoreMock).toHaveBeenCalled();
    expect(eventEmitter.emit).toHaveBeenCalledWith('session.revoked', {
      userId: 9,
      jti: 'jti-9',
    });
  });

  it('changePassword rejects confirmPassword mismatch and updates valid password', async () => {
    await expect(
      service.changePassword(
        {
          currentPassword: 'Password1',
          newPassword: 'Password2',
          confirmPassword: 'Password3',
        },
        1,
      ),
    ).rejects.toThrow(BadRequestException);

    const hash = await bcrypt.hash('Password1', 4);
    authRepo.findCurrentPassword.mockResolvedValue(hash);

    const res = await service.changePassword(
      {
        currentPassword: 'Password1',
        newPassword: 'Password2',
        confirmPassword: 'Password2',
      },
      1,
    );
    expect(res.success).toBe(true);
    expect(authRepo.changePassword).toHaveBeenCalledWith(
      1,
      expect.any(String),
      false, // no mailed code here, so nothing is proven about the email
    );
    expect(eventEmitter.emit).toHaveBeenCalledWith('session.revoked', {
      userId: 1,
    });
  });

  it('resetPassword goes through the revoking password update and closes live sessions', async () => {
    otpService.getEmailFromToken.mockResolvedValue('user@test.com');
    authRepo.findByEmail.mockResolvedValue({ id: 6 } as TBUserDefault);

    await service.resetPassword({ resetToken: 'tok', password: 'Password2' });

    // The code came from the mailbox, so the email is proven as well.
    expect(authRepo.changePassword).toHaveBeenCalledWith(
      6,
      expect.any(String),
      true,
    );
    expect(eventEmitter.emit).toHaveBeenCalledWith('session.revoked', {
      userId: 6,
    });
  });

  it('refreshToken rejects a token issued before the password changed', async () => {
    jwtService.verify.mockReturnValue({
      sub: 3,
      type: 'refresh',
      tokenVersion: 0,
    });
    authRepo.findById.mockResolvedValue({
      id: 3,
      status: UserStatus.ACTIVE,
      userRole: UserRole.USER,
      isEmailVerified: true,
      tokenVersion: 1,
    } as TBUserDefault);

    await expect(service.refreshToken('old')).rejects.toThrow(
      UnauthorizedException,
    );
    expect(jwtService.sign).not.toHaveBeenCalled();
  });

  it('registerOwner consumes OWN OTP, creates pending application, and emits event', async () => {
    authRepo.findByEmail.mockResolvedValue(null);
    authRepo.createUser.mockResolvedValue({
      id: 77,
      email: 'owner-new@test.com',
    } as TBUserDefault);
    ownerAppRepo.createAndSave.mockResolvedValue({
      id: 501,
    } as TBOwnerApplication);

    const res = await service.registerOwner({
      fullName: 'Chu Co So',
      email: 'owner-new@test.com',
      phoneNumber: '0912345678',
      password: 'Password1',
      businessName: 'StayHub Villa',
      businessAddress: '12 Pho Hue',
      otp: '123456',
    });

    expect(otpService.consumeVerificationForEmail).toHaveBeenCalledWith({
      email: 'owner-new@test.com',
      purpose: OtpPurpose.OWN,
      verificationToken: undefined,
      otp: '123456',
    });
    expect(res).toEqual({
      message: 'Owner registration application submitted successfully',
      applicationId: 501,
      ownerRequestStatus: OwnerRequestStatus.PENDING,
    });
    expect(eventEmitter.emit).toHaveBeenCalledWith(
      'owner-application.submitted',
      expect.objectContaining({ userId: 77, applicationId: 501 }),
    );
  });

  describe('registerOwner with an email that already has an account', () => {
    const register = () =>
      service.registerOwner({
        fullName: 'Chu Co So',
        email: 'half@test.com',
        phoneNumber: '0912345678',
        password: 'Password1',
        businessName: 'StayHub Villa',
        businessAddress: '12 Pho Hue',
        otp: '123456',
      });
    const existing = (changes: Partial<TBUserDefault> = {}) =>
      authRepo.findByEmail.mockResolvedValue({
        id: 8,
        userProfileId: 9,
        email: 'half@test.com',
        status: UserStatus.ACTIVE,
        userRole: UserRole.USER,
        isEmailVerified: false,
        ...changes,
      } as TBUserDefault);

    beforeEach(() => {
      ownerAppRepo.createAndSave.mockResolvedValue({
        id: 502,
      } as TBOwnerApplication);
      authRepo.updateUnverifiedUser.mockResolvedValue(true);
    });

    it('takes over an unfinished sign-up once the code is right', async () => {
      existing();
      await expect(register()).resolves.toMatchObject({ applicationId: 502 });
      expect(authRepo.createUser).not.toHaveBeenCalled();
      const [id, profileId, user, profile] =
        authRepo.updateUnverifiedUser.mock.calls[0];
      expect([id, profileId]).toEqual([8, 9]);
      expect(user).toMatchObject({
        isEmailVerified: true,
        isApplyingForOwner: true,
        ownerRequestStatus: OwnerRequestStatus.PENDING,
      });
      expect(await bcrypt.compare('Password1', user.password!)).toBe(true);
      expect(profile).toEqual({
        fullName: 'Chu Co So',
        phoneNumber: '0912345678',
      });
    });

    it('changes nothing when the code is wrong', async () => {
      existing();
      otpService.consumeVerificationForEmail.mockRejectedValueOnce(
        new Error('wrong code'),
      );
      await expect(register()).rejects.toThrow('wrong code');
      expect(authRepo.updateUnverifiedUser).not.toHaveBeenCalled();
    });

    it.each([
      ['verified', { isEmailVerified: true }],
      ['blocked', { status: UserStatus.BLOCKED }],
      ['non-customer', { userRole: UserRole.OWNER }],
    ])('refuses a %s account without using the code', async (_, changes) => {
      existing(changes);
      await expect(register()).rejects.toThrow(ConflictException);
      expect(otpService.consumeVerificationForEmail).not.toHaveBeenCalled();
    });

    it('refuses when the account was verified in the meantime', async () => {
      existing();
      authRepo.updateUnverifiedUser.mockResolvedValue(false);
      await expect(register()).rejects.toThrow(ConflictException);
      expect(ownerAppRepo.createAndSave).not.toHaveBeenCalled();
    });
  });
});
