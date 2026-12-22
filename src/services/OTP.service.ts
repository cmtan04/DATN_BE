import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import 'dotenv/config';
import * as crypto from 'node:crypto';
import {
  OtpPurpose,
  OwnerRequestStatus,
  UserRole,
} from '@/assets/enum/user.enum';
import { VerifyOtpDto, VerifyResetTokenDto } from '@/dtos/OTP.dto';
import { AuthRepository } from '@/repositories/auth.repository';
import { OtpRepository } from '@/repositories/otp.repository';
import { OwnerApplicationRepository } from '@/repositories/owner-application.repository';
import { MailService } from '@/services/mail.service';

const OTP_TTL_MS = 5 * 60 * 1000;
const OTP_SEND_WINDOW_MS = 60 * 60 * 1000;
const MAX_OTPS_PER_WINDOW = 5;

@Injectable()
export class OtpService {
  private readonly logger = new Logger(OtpService.name);

  constructor(
    private readonly otpRepository: OtpRepository,
    private readonly mailService: MailService,
    private readonly authRepository: AuthRepository,
    private readonly ownerApplicationRepository: OwnerApplicationRepository,
  ) {}

  public async deleteOldOtps(
    email: string,
    purpose?: OtpPurpose,
  ): Promise<void> {
    await this.otpRepository.deleteOldOtps(email, purpose);
  }

  /** Used codes count too: the account may be about to be marked verified. */
  public async hasLiveCode(
    email: string,
    purpose: OtpPurpose,
  ): Promise<boolean> {
    return (
      (await this.otpRepository.countRecentOtps(email, purpose, new Date())) > 0
    );
  }

  private async saveNewOtp(
    email: string,
    purpose: OtpPurpose,
  ): Promise<string> {
    // Each new code brings fresh attempts, so the number of codes is capped too.
    const countRecent = () =>
      this.otpRepository.countRecentOtps(
        email,
        purpose,
        new Date(Date.now() - OTP_SEND_WINDOW_MS + OTP_TTL_MS),
      );
    const tooMany = () =>
      new HttpException(
        'Bạn đã yêu cầu quá nhiều mã OTP. Vui lòng thử lại sau 1 giờ.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    if ((await countRecent()) >= MAX_OTPS_PER_WINDOW) throw tooMany();
    await this.otpRepository.invalidateActiveOtps(email, purpose);
    const otpCode = crypto.randomInt(100000, 1000000).toString();
    const expiresAt = new Date(Date.now() + OTP_TTL_MS);
    const saved = await this.otpRepository.saveNewOtp(
      email,
      otpCode,
      expiresAt,
      purpose,
    );
    // Parallel requests can all pass the first count, so count again with this row in.
    if ((await countRecent()) > MAX_OTPS_PER_WINDOW) {
      await this.otpRepository.markOtpUsed(saved.id);
      throw tooMany();
    }
    return otpCode;
  }

  private async useOnce(id: number): Promise<void> {
    if (!(await this.otpRepository.markOtpUsed(id))) {
      throw new BadRequestException('Mã OTP đã được sử dụng!');
    }
  }

  private async claimMatchingOtp(
    email: string,
    purpose: OtpPurpose,
    otp: string,
  ): Promise<void> {
    const validOtp = await this.otpRepository.findValidOtp(email, purpose);
    if (!validOtp || !validOtp.otp) {
      throw new NotFoundException(
        'Không tìm thấy OTP hợp lệ cho email này hoặc đã hết hạn!',
      );
    }
    if (!(await this.otpRepository.claimAttempt(validOtp.id))) {
      throw new BadRequestException(
        'Bạn đã nhập sai OTP quá nhiều lần. Vui lòng yêu cầu mã mới!',
      );
    }
    if (validOtp.otp !== otp) {
      throw new BadRequestException('Mã OTP không chính xác hoặc đã hết hạn!');
    }
    await this.useOnce(validOtp.id);
  }

  public async saveNewToken(
    email: string,
    purpose: OtpPurpose = OtpPurpose.RESET,
  ): Promise<string> {
    await this.otpRepository.invalidateActiveOtps(email, purpose);
    const resetToken = crypto.randomBytes(32).toString('hex');
    const tokenExpiresAt = new Date();
    tokenExpiresAt.setMinutes(tokenExpiresAt.getMinutes() + 5);
    await this.otpRepository.saveNewToken(
      email,
      resetToken,
      tokenExpiresAt,
      purpose,
    );
    return resetToken;
  }

  private async validateSendPreconditions(
    email: string,
    purpose: OtpPurpose,
  ): Promise<void> {
    const user = await this.authRepository.findByEmail(email);

    if (purpose === OtpPurpose.RESET && !user) {
      throw new NotFoundException('Email không tồn tại trong hệ thống.');
    }

    if (purpose === OtpPurpose.REG && user?.isEmailVerified) {
      throw new ConflictException('Email đã được đăng ký.');
    }

    if (purpose === OtpPurpose.OWN && user) {
      if (
        user.userRole === Number(UserRole.OWNER) ||
        user.userRole === Number(UserRole.ADMIN) ||
        user.ownerRequestStatus === Number(OwnerRequestStatus.APPROVED)
      ) {
        throw new ConflictException(
          'Tài khoản đã là Chủ cơ sở hoặc không hợp lệ để đăng ký.',
        );
      }

      const activeApp =
        await this.ownerApplicationRepository.findActiveByUserId(user.id);

      if (
        activeApp ||
        user.ownerRequestStatus === Number(OwnerRequestStatus.PENDING)
      ) {
        throw new ConflictException(
          'Tài khoản đã có hồ sơ đăng ký Chủ cơ sở đang chờ duyệt.',
        );
      }
    }
  }

  public async sendOtp(
    email: string,
    purpose: OtpPurpose = OtpPurpose.RESET,
  ): Promise<{
    success: boolean;
    message: string;
  }> {
    try {
      await this.validateSendPreconditions(email, purpose);
      const otpCode = await this.saveNewOtp(email, purpose);

      const mailOptions = {
        to: email,
        subject: '[StayHub] Mã xác thực OTP của bạn',
        html: `
          <div style="font-family: Arial, sans-serif; max-width: 500px; margin: auto; padding: 20px; border: 1px solid #ddd; border-radius: 10px;">
            <h2 style="color: #1a73e8; text-align: center;">MÃ XÁC THỰC OTP</h2>
            <p>Mã OTP (${purpose}) của bạn là:</p>
            <div style="text-align: center; margin: 25px 0;">
              <span style="font-size: 30px; font-weight: bold; color: #202124; background: #f1f3f4; padding: 10px 20px; border-radius: 5px; letter-spacing: 4px; border: 1px dashed #1a73e8;">
                ${otpCode}
              </span>
            </div>
            <p style="color: #5f6368; font-size: 13px;">Mã chỉ có hiệu lực trong vòng <b>5 phút</b>.</p>
          </div>
        `,
      };

      // Dispatch email outside DB persistence so SMTP failures don't hold DB connections
      this.mailService
        .sendMail(mailOptions.to, mailOptions.subject, mailOptions.html)
        .catch((error) => {
          this.logger.error(
            `[Background Mail Error] Lỗi gửi OTP đến ${email}`,
            error instanceof Error ? error.stack : String(error),
          );
        });

      return {
        success: true,
        message: 'Mã OTP đã được gửi đến email của bạn!',
      };
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }
      this.logger.error('Lỗi sendOtp:', error);
      throw new InternalServerErrorException(
        'Không thể tạo mã OTP, vui lòng thử lại sau.',
      );
    }
  }

  public async verifyOtp({
    email,
    otp,
    purpose = OtpPurpose.RESET,
  }: VerifyOtpDto): Promise<{
    success: boolean;
    message: string;
    resetToken?: string;
  }> {
    await this.claimMatchingOtp(email, purpose, otp);

    if (purpose === OtpPurpose.REG) {
      await this.authRepository.markEmailVerified(email);
      return {
        success: true,
        message: 'Xác thực email thành công!',
      };
    }

    const resetToken = await this.saveNewToken(email, purpose);

    return {
      success: true,
      message: 'Xác thực mã OTP thành công!',
      resetToken,
    };
  }

  public async consumeVerificationForEmail(params: {
    email: string;
    purpose: OtpPurpose;
    verificationToken?: string;
    otp?: string;
  }): Promise<void> {
    const { email, purpose, verificationToken, otp } = params;

    if (verificationToken) {
      const record = await this.otpRepository.getRecordFromToken(
        verificationToken,
        purpose,
      );
      if (!record || record.email !== email) {
        throw new BadRequestException(
          'Token xác thực OTP không hợp lệ hoặc đã hết hạn!',
        );
      }
      await this.useOnce(record.id);
      await this.otpRepository.deleteOldOtps(email, purpose);
      return;
    }

    if (otp) {
      await this.claimMatchingOtp(email, purpose, otp);
      await this.otpRepository.deleteOldOtps(email, purpose);
      return;
    }

    throw new BadRequestException(
      'Vui lòng cung cấp mã OTP hoặc token xác thực!',
    );
  }

  public async getEmailFromToken(
    { resetToken }: VerifyResetTokenDto,
    purpose: OtpPurpose = OtpPurpose.RESET,
  ): Promise<string> {
    const record = await this.otpRepository.getRecordFromToken(
      resetToken,
      purpose,
    );
    if (!record) {
      throw new NotFoundException(
        'Không tìm thấy token hợp lệ cho email này hoặc đã hết hạn!',
      );
    }

    return record.email;
  }
}
