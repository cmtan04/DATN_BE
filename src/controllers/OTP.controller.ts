import {
  BadRequestException,
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
} from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { OtpService } from '@/services/OTP.service';
import { Public } from '@/common/decorators/public.decorator';
import { CredentialThrottle } from '@/common/throttle.config';
import { OtpRequestDto, VerifyOtpDto } from '@/dtos/OTP.dto';
import { OtpPurpose } from '@/assets/enum/user.enum';

@ApiTags('OTP')
@Controller('otp')
export class OtpController {
  constructor(private readonly otpService: OtpService) {}

  @Post('send')
  @CredentialThrottle()
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Send purpose-bound 6-digit OTP to email' })
  @ApiResponse({ status: 200, description: 'OTP dispatched successfully' })
  @ApiResponse({ status: 404, description: 'Email not found for RESET' })
  @ApiResponse({ status: 409, description: 'Conflict for REG/OWN purpose' })
  async sendOtp(
    @Body() payload: OtpRequestDto,
  ): Promise<{ success: boolean; message: string }> {
    if (!payload.email) {
      throw new BadRequestException('Vui lòng cung cấp email hợp lệ!');
    }
    return await this.otpService.sendOtp(
      payload.email,
      payload.purpose ?? OtpPurpose.RESET,
    );
  }

  @Post('verify')
  @CredentialThrottle()
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Verify 6-digit OTP for REG, RESET, or OWN purpose',
  })
  @ApiResponse({ status: 200, description: 'OTP verified successfully' })
  @ApiResponse({ status: 400, description: 'Invalid or expired OTP' })
  async verifyOtp(
    @Body() payload: VerifyOtpDto,
  ): Promise<{ success: boolean; message: string; resetToken?: string }> {
    if (!payload.email || !payload.otp) {
      throw new BadRequestException('Vui lòng cung cấp đầy đủ email và OTP!');
    }
    return await this.otpService.verifyOtp({
      ...payload,
      purpose: payload.purpose ?? OtpPurpose.RESET,
    });
  }
}
