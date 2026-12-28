import {
  BadRequestException,
  ConflictException,
  Logger,
  HttpStatus,
  NotFoundException,
} from '@nestjs/common';
import { QueryFailedError } from 'typeorm';
import { inspect } from 'util';
import { OtpService } from './OTP.service';
import { AuthRepository } from '@/repositories/auth.repository';
import { OtpRepository } from '@/repositories/otp.repository';
import { OwnerApplicationRepository } from '@/repositories/owner-application.repository';
import { MailService } from '@/services/mail.service';
import { TBUserDefault } from '@/entities/user/user_default.entity';
import { TBOTP } from '@/entities/otp.entity';
import {
  OtpPurpose,
  OwnerRequestStatus,
  UserRole,
} from '@/assets/enum/user.enum';

describe('OtpService', () => {
  let service: OtpService;
  let otpRepo: jest.Mocked<OtpRepository>;
  let mailService: jest.Mocked<MailService>;
  let authRepo: jest.Mocked<AuthRepository>;
  let ownerAppRepo: jest.Mocked<OwnerApplicationRepository>;

  beforeEach(() => {
    otpRepo = {
      deleteOldOtps: jest.fn(),
      invalidateActiveOtps: jest.fn(),
      markOtpUsed: jest.fn().mockResolvedValue(true),
      saveNewOtp: jest.fn().mockResolvedValue({ id: 1 }),
      saveNewToken: jest.fn(),
      findValidOtp: jest.fn(),
      getRecordFromToken: jest.fn(),
      claimAttempt: jest.fn().mockResolvedValue(true),
      countRecentOtps: jest.fn().mockResolvedValue(0),
    } as unknown as jest.Mocked<OtpRepository>;

    mailService = {
      sendMail: jest.fn().mockResolvedValue(undefined),
    } as unknown as jest.Mocked<MailService>;

    authRepo = {
      findByEmail: jest.fn(),
      markEmailVerified: jest.fn(),
    } as unknown as jest.Mocked<AuthRepository>;

    ownerAppRepo = {
      findActiveByUserId: jest.fn(),
    } as unknown as jest.Mocked<OwnerApplicationRepository>;

    service = new OtpService(otpRepo, mailService, authRepo, ownerAppRepo);
  });

  it('logs a failed query without the code it was saving', async () => {
    const log = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    authRepo.findByEmail.mockResolvedValue(null);
    otpRepo.saveNewOtp.mockRejectedValue(
      new QueryFailedError(
        'INSERT INTO otp VALUES (?)',
        ['private-otp'],
        new Error('Lock wait timeout'),
      ),
    );
    await expect(
      service.sendOtp('a@test.com', OtpPurpose.REG),
    ).rejects.toMatchObject({ status: 500 });
    const logged = inspect(log.mock.calls, { depth: 9 });
    log.mockRestore();
    expect(logged).toContain('Lock wait timeout');
    expect(logged).not.toContain('private-otp');
  });

  it('throws NotFoundException on RESET when email is not registered without sending mail', async () => {
    authRepo.findByEmail.mockResolvedValue(null);

    await expect(
      service.sendOtp('missing@test.com', OtpPurpose.RESET),
    ).rejects.toThrow(NotFoundException);
    expect(mailService.sendMail).not.toHaveBeenCalled();
  });

  it('throws ConflictException on REG when email is already verified', async () => {
    authRepo.findByEmail.mockResolvedValue({
      id: 1,
      isEmailVerified: true,
    } as TBUserDefault);

    await expect(
      service.sendOtp('verified@test.com', OtpPurpose.REG),
    ).rejects.toThrow(ConflictException);
    expect(mailService.sendMail).not.toHaveBeenCalled();
  });

  it('throws ConflictException on OWN when account already has pending application or is owner', async () => {
    authRepo.findByEmail.mockResolvedValue({
      id: 2,
      userRole: UserRole.USER,
      ownerRequestStatus: OwnerRequestStatus.PENDING,
    } as TBUserDefault);
    ownerAppRepo.findActiveByUserId.mockResolvedValue(null);

    await expect(
      service.sendOtp('pending@test.com', OtpPurpose.OWN),
    ).rejects.toThrow(ConflictException);
  });

  it('invalidates prior OTPs, saves 6-digit OTP, and dispatches mail for registered RESET', async () => {
    authRepo.findByEmail.mockResolvedValue({ id: 1 } as TBUserDefault);

    const res = await service.sendOtp('user@test.com', OtpPurpose.RESET);

    expect(res.success).toBe(true);
    expect(otpRepo.invalidateActiveOtps).toHaveBeenCalledWith(
      'user@test.com',
      OtpPurpose.RESET,
    );
    expect(otpRepo.saveNewOtp).toHaveBeenCalledWith(
      'user@test.com',
      expect.stringMatching(/^\d{6}$/),
      expect.any(Date),
      OtpPurpose.RESET,
    );
    expect(mailService.sendMail).toHaveBeenCalled();
  });

  it('marks OTP used and activates user on REG verifyOtp without resetToken', async () => {
    otpRepo.findValidOtp.mockResolvedValue({
      id: 10,
      email: 'new@test.com',
      otp: '123456',
      purpose: OtpPurpose.REG,
      isUsed: false,
    } as TBOTP);

    const res = await service.verifyOtp({
      email: 'new@test.com',
      otp: '123456',
      purpose: OtpPurpose.REG,
    });

    expect(otpRepo.markOtpUsed).toHaveBeenCalledWith(10);
    expect(authRepo.markEmailVerified).toHaveBeenCalledWith('new@test.com');
    expect(res).toEqual({
      success: true,
      message: 'Xác thực email thành công!',
    });
  });

  it.each(['verifyOtp', 'consumeVerificationForEmail'] as const)(
    '%s rejects even the correct OTP once the attempts are used up',
    async (method) => {
      otpRepo.findValidOtp.mockResolvedValue({
        id: 12,
        otp: '654321',
      } as TBOTP);
      otpRepo.claimAttempt.mockResolvedValue(false);

      await expect(
        service[method]({
          email: 'user@test.com',
          otp: '654321',
          purpose: OtpPurpose.OWN,
        }),
      ).rejects.toThrow(BadRequestException);
      expect(otpRepo.claimAttempt).toHaveBeenCalledWith(12);
      expect(otpRepo.markOtpUsed).not.toHaveBeenCalled();
    },
  );

  it('stops issuing OTPs after five in an hour for one email and purpose', async () => {
    authRepo.findByEmail.mockResolvedValue({ id: 1 } as TBUserDefault);
    otpRepo.countRecentOtps.mockResolvedValue(5);

    await expect(
      service.sendOtp('user@test.com', OtpPurpose.RESET),
    ).rejects.toMatchObject({ status: HttpStatus.TOO_MANY_REQUESTS });
    expect(otpRepo.invalidateActiveOtps).not.toHaveBeenCalled();
    expect(mailService.sendMail).not.toHaveBeenCalled();
  });

  it('withdraws a code that parallel requests pushed over the limit', async () => {
    authRepo.findByEmail.mockResolvedValue({ id: 1 } as TBUserDefault);
    otpRepo.countRecentOtps.mockResolvedValueOnce(4).mockResolvedValueOnce(6);

    await expect(
      service.sendOtp('user@test.com', OtpPurpose.RESET),
    ).rejects.toMatchObject({ status: HttpStatus.TOO_MANY_REQUESTS });
    expect(otpRepo.markOtpUsed).toHaveBeenCalledWith(1);
    expect(mailService.sendMail).not.toHaveBeenCalled();
  });

  it('rejects a correct OTP that a parallel request already used', async () => {
    otpRepo.findValidOtp.mockResolvedValue({ id: 13, otp: '654321' } as TBOTP);
    otpRepo.markOtpUsed.mockResolvedValue(false);

    await expect(
      service.verifyOtp({
        email: 'user@test.com',
        otp: '654321',
        purpose: OtpPurpose.REG,
      }),
    ).rejects.toThrow(BadRequestException);
    expect(authRepo.markEmailVerified).not.toHaveBeenCalled();
  });

  it('rejects wrong OTP on verifyOtp', async () => {
    otpRepo.findValidOtp.mockResolvedValue({
      id: 11,
      otp: '654321',
    } as TBOTP);

    await expect(
      service.verifyOtp({
        email: 'user@test.com',
        otp: '111111',
        purpose: OtpPurpose.RESET,
      }),
    ).rejects.toThrow(BadRequestException);
  });
});
