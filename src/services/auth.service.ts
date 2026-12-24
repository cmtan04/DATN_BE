import { HttpException, Injectable, Logger } from '@nestjs/common';
import { SignInRequestDto, SignInResponseDto } from '@/dtos/auth/signIn.dto';
import { SignUpRequestDto, SignUpResponseDto } from '@/dtos/auth/signUp.dto';
import { ChangePasswordDto } from '@/dtos/auth/changePassword.dto';
import {
  OwnerRegisterDto,
  OwnerRegisterResponseDto,
} from '@/dtos/auth/ownerRegister.dto';
import { VerifyEmailDto } from '@/dtos/auth/verifyEmail.dto';
import { AuthRepository } from '@/repositories/auth.repository';
import { OwnerApplicationRepository } from '@/repositories/owner-application.repository';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcrypt';
import { JwtPayload } from '@/dtos/jwt.dto';
import { JsonWebTokenError, JwtService } from '@nestjs/jwt';
import {
  OtpPurpose,
  OwnerRequestStatus,
  UserRole,
  UserStatus,
} from '@assets/enum/user.enum';
import { OtpService } from './OTP.service';
import { ResetPasswordDto } from '@/dtos/auth/forgotPassword.dto';
import { TBUserDefault } from '@/entities/user/user_default.entity';
import { TBOwnerApplication } from '@/entities/user/owner_application.entity';
import { TBTokenBlacklist } from '@/entities/token_blacklist.entity';
import { LessThan, Repository } from 'typeorm';
import { InjectRepository } from '@nestjs/typeorm';
import { Cron } from '@nestjs/schedule';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Transactional } from 'typeorm-transactional';
import { randomUUID } from 'crypto';
import { TokenAudience } from '@/common/decorators/audience.decorator';

import { RequestAccountUnlockDto } from '@/dtos/account-unlock.dto';
import { UnlockRequestDto } from '@/dtos/location-unlock.dto';
import { AccountUnlockService } from '@/services/account-unlock.service';
import { NotificationWriter } from '@/services/notification-writer.service';
import { NotificationRepository } from '@/repositories/notification.repository';
import { appError } from '@common/errors/app-error';
import { logSafe } from '@common/errors/log-safe';

const DEFAULT_USER_ROLE = UserRole.USER;
const ROUNDS = 10;

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly authRepository: AuthRepository,
    private readonly ownerApplicationRepository: OwnerApplicationRepository,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly otpService: OtpService,
    private readonly eventEmitter: EventEmitter2,
    @InjectRepository(TBTokenBlacklist)
    private readonly blacklistRepository: Repository<TBTokenBlacklist>,
    private readonly notificationWriter: NotificationWriter,
    private readonly notificationRepository: NotificationRepository,
    private readonly accountUnlocks: AccountUnlockService,
  ) {}

  public async signUp(payload: SignUpRequestDto): Promise<SignUpResponseDto> {
    const existing = await this.authRepository.findByEmail(payload.email);
    if (existing && existing.isEmailVerified) {
      throw appError('AUTH_EMAIL_TAKEN');
    }

    const hashedPassword = await this.hashPassword(payload.password);

    if (existing && !existing.isEmailVerified) {
      // The code confirms whichever password is stored when it is typed in, so
      // a stranger must not replace the password while a code is on its way.
      if (
        !(await this.verifyPassword(payload.password, existing.password)) &&
        (await this.otpService.hasLiveCode(payload.email, OtpPurpose.REG))
      ) {
        throw appError('AUTH_SIGN_UP_PENDING');
      }
      // First, so a refused code leaves the password alone too.
      await this.otpService.sendOtp(payload.email, OtpPurpose.REG);
      const updated = await this.authRepository.updateUnverifiedUser(
        existing.id,
        existing.userProfileId,
        { password: hashedPassword },
        {
          fullName: payload.fullName,
          phoneNumber: payload.phoneNumber,
        },
      );
      if (!updated) throw appError('AUTH_EMAIL_TAKEN');
    } else {
      await this.authRepository.createUser(
        {
          email: payload.email,
          password: hashedPassword,
          userRole: DEFAULT_USER_ROLE,
          status: UserStatus.ACTIVE,
          isEmailVerified: false,
        },
        {
          fullName: payload.fullName,
          phoneNumber: payload.phoneNumber,
        },
      );
      await this.otpService.sendOtp(payload.email, OtpPurpose.REG);
    }

    return {
      message:
        'Sign up successfully. Please verify your email using the OTP sent.',
    };
  }

  public async verifyEmail(
    payload: VerifyEmailDto,
  ): Promise<{ success: boolean; message: string }> {
    return await this.otpService.verifyOtp({
      email: payload.email,
      otp: payload.otp,
      purpose: OtpPurpose.REG,
    });
  }

  public async registerOwner(
    payload: OwnerRegisterDto,
  ): Promise<OwnerRegisterResponseDto> {
    const existing = await this.authRepository.findByEmail(payload.email);
    // An unfinished sign-up may go on here: the mailed code proves the email.
    if (
      existing &&
      (existing.isEmailVerified ||
        existing.status !== Number(UserStatus.ACTIVE) ||
        existing.userRole !== Number(UserRole.USER))
    ) {
      throw appError('AUTH_EMAIL_TAKEN');
    }

    // Outside the transaction: a rollback would give a wrong guess its attempt back.
    await this.otpService.consumeVerificationForEmail({
      email: payload.email,
      purpose: OtpPurpose.OWN,
      verificationToken: payload.verificationToken,
      otp: payload.otp,
    });

    const { user, application } = await this.persistOwnerRegistration(
      payload,
      existing,
    );

    this.eventEmitter.emit('owner-application.submitted', {
      userId: user.id,
      applicationId: application.id,
      requesterName: payload.fullName || payload.businessName || user.email,
    });

    return {
      message: 'Owner registration application submitted successfully',
      applicationId: application.id,
      ownerRequestStatus: OwnerRequestStatus.PENDING,
    };
  }

  @Transactional()
  private async persistOwnerRegistration(
    payload: OwnerRegisterDto,
    unverified: TBUserDefault | null,
  ): Promise<{ user: TBUserDefault; application: TBOwnerApplication }> {
    const userData = {
      password: await this.hashPassword(payload.password),
      isEmailVerified: true,
      isApplyingForOwner: true,
      ownerRequestStatus: OwnerRequestStatus.PENDING,
    };
    const profileData = {
      fullName: payload.fullName,
      phoneNumber: payload.phoneNumber,
    };
    if (
      unverified &&
      !(await this.authRepository.updateUnverifiedUser(
        unverified.id,
        unverified.userProfileId,
        userData,
        profileData,
      ))
    ) {
      throw appError('AUTH_EMAIL_TAKEN');
    }
    const user =
      unverified ??
      (await this.authRepository.createUser(
        {
          ...userData,
          email: payload.email,
          userRole: UserRole.USER,
          status: UserStatus.ACTIVE,
        },
        profileData,
      ));

    const application = await this.ownerApplicationRepository.createAndSave({
      userId: user.id,
      businessName: payload.businessName,
      businessAddress: payload.businessAddress,
      identityDocUrl: payload.identityDocUrl ?? null,
      description: payload.description ?? null,
    });

    await this.notificationWriter.stageOwnerApplication(application.id);
    return { user, application };
  }

  private async checkCredentials({
    email,
    password,
  }: Pick<SignInRequestDto, 'email' | 'password'>): Promise<TBUserDefault> {
    const user = await this.authRepository.findByEmail(email);
    if (!user || !(await this.verifyPassword(password, user.password))) {
      throw appError('AUTH_INVALID_CREDENTIALS');
    }
    return user;
  }

  public async requestUnlock(
    payload: RequestAccountUnlockDto,
  ): Promise<UnlockRequestDto> {
    const user = await this.checkCredentials(payload);
    // Anyone may sign up again with an unverified email and set its password.
    if (user.status === Number(UserStatus.BLOCKED) && !user.isEmailVerified) {
      throw appError('AUTH_EMAIL_NOT_VERIFIED');
    }
    return await this.accountUnlocks.ask(user.id, payload.message);
  }

  public async signIn(payload: SignInRequestDto): Promise<SignInResponseDto> {
    const user = await this.checkCredentials(payload);

    if (user.status === Number(UserStatus.BLOCKED)) {
      throw appError(
        'AUTH_ACCOUNT_BLOCKED',
        undefined,
        // An unverified email does not prove whose password this is.
        user.isEmailVerified
          ? { extra: { lock: await this.accountUnlocks.describeLock(user) } }
          : {},
      );
    }
    if (user.status !== Number(UserStatus.ACTIVE)) {
      throw appError('AUTH_ACCOUNT_INACTIVE');
    }
    if (!user.isEmailVerified) {
      throw appError('AUTH_EMAIL_NOT_VERIFIED');
    }

    const audience: TokenAudience = payload.audience ?? 'client';
    this.assertRoleAllowedForAudience(user.userRole, audience);

    const jwtPayload: JwtPayload = {
      sub: user.id,
      email: user.email,
      status: user.status,
      role: user.userRole,
      isEmailVerified: user.isEmailVerified,
      aud: audience,
      tokenVersion: user.tokenVersion ?? 0,
    };

    try {
      const accessToken = this.jwtService.sign(jwtPayload, {
        expiresIn: '1d',
        jwtid: randomUUID(),
      });

      const refreshToken = this.jwtService.sign(
        { ...jwtPayload, type: 'refresh' },
        {
          secret: this.configService.getOrThrow<string>('JWT_REFRESH_SECRET'),
          expiresIn: payload.rememberMe ? '30d' : '7d',
          jwtid: randomUUID(),
        },
      );

      return {
        message: 'Sign in successfully',
        accessToken,
        refreshToken,
      };
    } catch (error) {
      this.logger.error(logSafe(error));
      throw appError('AUTH_SIGN_IN_FAILED');
    }
  }

  private assertRoleAllowedForAudience(
    role: UserRole,
    audience: TokenAudience,
  ): void {
    if (audience === 'client' && role === UserRole.ADMIN) {
      throw appError('AUTH_ADMIN_CMS_ONLY');
    }

    if (audience === 'cms' && role === UserRole.USER) {
      throw appError('AUTH_CUSTOMER_NOT_IN_CMS');
    }
  }

  private async hashPassword(password: string): Promise<string> {
    return await bcrypt.hash(password, ROUNDS);
  }

  private async verifyPassword(
    password: string,
    storedPassword: string,
  ): Promise<boolean> {
    return await bcrypt.compare(password, storedPassword);
  }

  public async refreshToken(refreshToken: string): Promise<SignInResponseDto> {
    try {
      const decoded = this.jwtService.verify<JwtPayload & { type?: string }>(
        refreshToken,
        {
          secret: this.configService.getOrThrow<string>('JWT_REFRESH_SECRET'),
        },
      );

      if (decoded.type !== 'refresh') {
        throw appError('AUTH_SESSION_EXPIRED');
      }

      if (decoded.jti && (await this.isTokenBlacklisted(decoded.jti))) {
        throw appError('AUTH_SESSION_EXPIRED');
      }

      const user = await this.authRepository.findById(Number(decoded.sub));
      if (!user || user.status !== Number(UserStatus.ACTIVE)) {
        throw appError('AUTH_ACCOUNT_INACTIVE');
      }
      if (!user.isEmailVerified) {
        throw appError('AUTH_EMAIL_NOT_VERIFIED');
      }
      if ((decoded.tokenVersion ?? 0) !== (user.tokenVersion ?? 0)) {
        throw appError('AUTH_SESSION_EXPIRED');
      }

      const audience: TokenAudience = decoded.aud ?? 'client';
      this.assertRoleAllowedForAudience(user.userRole, audience);

      const jwtPayload: JwtPayload = {
        sub: user.id,
        email: user.email,
        status: user.status,
        role: user.userRole,
        isEmailVerified: user.isEmailVerified,
        aud: audience,
        tokenVersion: user.tokenVersion ?? 0,
      };

      const accessToken = this.jwtService.sign(jwtPayload, {
        expiresIn: '1d',
        jwtid: randomUUID(),
      });

      return {
        message: 'Token refreshed successfully',
        accessToken,
      };
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }
      // An old or wrong token is normal; anything else is our own fault.
      if (!(error instanceof JsonWebTokenError))
        this.logger.error(logSafe(error));
      throw appError('AUTH_SESSION_EXPIRED');
    }
  }

  public async resetPassword(resetPasswordDto: ResetPasswordDto) {
    const { resetToken, password } = resetPasswordDto;

    if (!resetToken?.trim() || !password?.trim()) {
      throw appError('AUTH_RESET_DATA_REQUIRED');
    }

    const email = await this.otpService.getEmailFromToken(
      { resetToken },
      OtpPurpose.RESET,
    );

    const user = await this.authRepository.findByEmail(email);
    if (!user) {
      throw appError('AUTH_RESET_ACCOUNT_NOT_FOUND');
    }

    await this.updatePasswordAndRevoke(user.id, password, true);

    await this.otpService.deleteOldOtps(email, OtpPurpose.RESET);

    return {
      success: true,
      message: 'Mật khẩu của bạn đã được thay đổi thành công!',
    };
  }

  public async changePassword(
    changePasswordDto: ChangePasswordDto,
    userId: number,
  ) {
    const { currentPassword, newPassword, confirmPassword } = changePasswordDto;

    if (confirmPassword !== undefined && confirmPassword !== newPassword) {
      throw appError('AUTH_PASSWORD_CONFIRM_MISMATCH');
    }

    const storedPassword =
      await this.authRepository.findCurrentPassword(userId);
    if (!storedPassword) {
      throw appError('AUTH_ACCOUNT_NOT_FOUND');
    }

    const isCurrentPasswordValid = await this.verifyPassword(
      currentPassword,
      storedPassword,
    );
    if (!isCurrentPasswordValid) {
      throw appError('AUTH_CURRENT_PASSWORD_WRONG');
    }

    await this.updatePasswordAndRevoke(userId, newPassword);

    return {
      success: true,
      message: 'Your password has been changed successfully!',
    };
  }

  private async updatePasswordAndRevoke(
    userId: number,
    password: string,
    emailProven = false,
  ): Promise<void> {
    await this.authRepository.changePassword(
      userId,
      await this.hashPassword(password),
      emailProven,
    );
    this.eventEmitter.emit('session.revoked', { userId });
  }

  async pingDatabase(): Promise<void> {
    await this.authRepository.pingDatabase();
  }

  private verifyTokenIgnoreExpiration(
    token: string,
    secret: string,
  ): (JwtPayload & { exp?: number }) | null {
    try {
      return this.jwtService.verify<JwtPayload & { exp?: number }>(token, {
        secret,
        ignoreExpiration: true,
      });
    } catch {
      return null;
    }
  }

  private async insertBlacklistIdempotent(
    jti: string,
    userId: number,
    exp?: number,
  ): Promise<void> {
    const expiresAt = exp
      ? new Date(exp * 1000)
      : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    await this.blacklistRepository
      .createQueryBuilder()
      .insert()
      .into(TBTokenBlacklist)
      .values({ jti, userId, expiresAt })
      .orIgnore()
      .execute();
  }

  public async logout(
    accessToken?: string,
    refreshToken?: string,
    deviceToken?: string,
  ): Promise<void> {
    let userId: number | undefined;
    if (accessToken?.trim()) {
      const accessSecret =
        this.configService.get<string>('JWT_ACCESS_SECRET') ?? '';
      const accessPayload = this.verifyTokenIgnoreExpiration(
        accessToken.trim(),
        accessSecret,
      );
      userId = accessPayload?.sub;
      if (accessPayload?.jti) {
        await this.insertBlacklistIdempotent(
          accessPayload.jti,
          accessPayload.sub ?? 0,
          accessPayload.exp,
        );
        this.eventEmitter.emit('session.revoked', {
          userId: accessPayload.sub ?? 0,
          jti: accessPayload.jti,
        });
      }
    }

    if (refreshToken?.trim()) {
      const refreshSecret =
        this.configService.get<string>('JWT_REFRESH_SECRET') ?? '';
      const refreshPayload = this.verifyTokenIgnoreExpiration(
        refreshToken.trim(),
        refreshSecret,
      );
      userId ??= refreshPayload?.sub;
      if (refreshPayload?.jti) {
        await this.insertBlacklistIdempotent(
          refreshPayload.jti,
          refreshPayload.sub ?? 0,
          refreshPayload.exp,
        );
        this.eventEmitter.emit('session.revoked', {
          userId: refreshPayload.sub ?? 0,
        });
      }
    }

    if (deviceToken?.trim() && userId) {
      await this.notificationRepository.removeDeviceToken(
        userId,
        deviceToken.trim(),
      );
    }
  }

  public async isTokenBlacklisted(jti: string): Promise<boolean> {
    const count = await this.blacklistRepository.count({ where: { jti } });
    return count > 0;
  }

  @Cron('0 3 * * *')
  async cleanupExpiredBlacklistTokens(): Promise<void> {
    const result = await this.blacklistRepository.delete({
      expiresAt: LessThan(new Date()),
    });
    this.logger.log(
      `Cleaned up ${result.affected ?? 0} expired blacklist entries`,
    );
  }
}
