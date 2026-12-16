import {
  BadRequestException,
  ConflictException,
  HttpException,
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
import { TBOTP } from '@/entities/otp.entity';
import { AuthRepository } from '@/repositories/auth.repository';
import { OtpRepository } from '@/repositories/otp.repository';
import { OwnerApplicationRepository } from '@/repositories/owner-application.repository';
import { MailService } from '@/services/mail.service';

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

  private async saveNewOtp(
    email: string,
    purpose: OtpPurpose,
  ): Promise<string> {
    await this.otpRepository.invalidateActiveOtps(email, purpose);
    const otpCode = crypto.randomInt(100000, 1000000).toString();
    const expiresAt = new Date();
    expiresAt.setMinutes(expiresAt.getMinutes() + 5);
    await this.otpRepository.saveNewOtp(email, otpCode, expiresAt, purpose);
    return otpCode;
  }

  private async findValidOtp(
    email: string,
    purpose: OtpPurpose,
  ): Promise<TBOTP> {
    const validOtp = await this.otpRepository.findValidOtp(email, purpose);
    if (!validOtp || !validOtp.otp) {
      throw new NotFoundException(
        'Không tìm thấy OTP hợp lệ cho email này hoặc đã hết hạn!',
      );
    }
    return validOtp;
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
    const validOtp = await this.findValidOtp(email, purpose);
    if (validOtp.otp !== otp) {
      throw new BadRequestException('Mã OTP không chính xác hoặc đã hết hạn!');
    }

    await this.otpRepository.markOtpUsed(validOtp.id);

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
      await this.otpRepository.markOtpUsed(record.id);
      await this.otpRepository.deleteOldOtps(email, purpose);
      return;
    }

    if (otp) {
      const validOtp = await this.findValidOtp(email, purpose);
      if (validOtp.otp !== otp) {
        throw new BadRequestException(
          'Mã OTP không chính xác hoặc đã hết hạn!',
        );
      }
      await this.otpRepository.markOtpUsed(validOtp.id);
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
