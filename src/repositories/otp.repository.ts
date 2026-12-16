import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { TBOTP } from '@/entities/otp.entity';
import { MoreThan, Repository } from 'typeorm';
import { OtpPurpose } from '@/assets/enum/user.enum';

@Injectable()
export class OtpRepository {
  constructor(
    @InjectRepository(TBOTP)
    private readonly otpRepository: Repository<TBOTP>,
  ) {}

  async deleteOldOtps(email: string, purpose?: OtpPurpose): Promise<void> {
    await this.otpRepository.delete({
      email,
      ...(purpose ? { purpose } : {}),
    });
  }

  async invalidateActiveOtps(
    email: string,
    purpose: OtpPurpose,
  ): Promise<void> {
    await this.otpRepository.update(
      { email, purpose, isUsed: false },
      { isUsed: true },
    );
  }

  async markOtpUsed(id: number): Promise<void> {
    await this.otpRepository.update({ id }, { isUsed: true });
  }

  async saveNewOtp(
    email: string,
    otp: string,
    expiresAt: Date,
    purpose: OtpPurpose = OtpPurpose.RESET,
  ): Promise<TBOTP> {
    const newOtp = this.otpRepository.create({
      email,
      otp,
      expiresAt,
      purpose,
      isUsed: false,
    });
    return await this.otpRepository.save(newOtp);
  }

  async saveNewToken(
    email: string,
    resetToken: string,
    tokenExpiresAt: Date,
    purpose: OtpPurpose = OtpPurpose.RESET,
  ): Promise<TBOTP> {
    const newToken = this.otpRepository.create({
      email,
      resetToken,
      tokenExpiresAt,
      purpose,
      isUsed: false,
    });
    return await this.otpRepository.save(newToken);
  }

  async findValidOtp(
    email: string,
    purpose: OtpPurpose = OtpPurpose.RESET,
  ): Promise<TBOTP | null> {
    return await this.otpRepository.findOne({
      where: {
        email,
        purpose,
        isUsed: false,
        expiresAt: MoreThan(new Date()),
      },
      order: { id: 'DESC' },
    });
  }

  async getRecordFromToken(
    resetToken: string,
    purpose?: OtpPurpose,
  ): Promise<TBOTP | null> {
    return await this.otpRepository.findOne({
      where: {
        resetToken,
        isUsed: false,
        ...(purpose ? { purpose } : {}),
        tokenExpiresAt: MoreThan(new Date()),
      },
    });
  }
}
