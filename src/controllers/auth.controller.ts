import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Post,
} from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  RefreshTokenRequestDto,
  SignInRequestDto,
  SignInResponseDto,
} from '@/dtos/auth/signIn.dto';
import { SignUpRequestDto, SignUpResponseDto } from '@/dtos/auth/signUp.dto';
import { VerifyEmailDto } from '@/dtos/auth/verifyEmail.dto';
import {
  OwnerRegisterDto,
  OwnerRegisterResponseDto,
} from '@/dtos/auth/ownerRegister.dto';
import {
  RequestAccountUnlockDto,
  SignInRefusedDto,
} from '@/dtos/account-unlock.dto';
import { UnlockRequestDto } from '@/dtos/location-unlock.dto';
import { AuthService } from '@/services/auth.service';
import { Public } from '@/common/decorators/public.decorator';
import { CredentialThrottle } from '@/common/throttle.config';
import { ResetPasswordDto } from '@/dtos/auth/forgotPassword.dto';
import { LogoutRequestDto } from '@/dtos/auth/logout.dto';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post('sign-up')
  @CredentialThrottle()
  @ApiOperation({ summary: 'Register customer account and dispatch REG OTP' })
  @ApiResponse({ status: 201, type: SignUpResponseDto })
  @ApiResponse({ status: 409, description: 'Email already exists' })
  public async signUp(
    @Body() payload: SignUpRequestDto,
  ): Promise<SignUpResponseDto> {
    return await this.authService.signUp(payload);
  }

  @Public()
  @Post('verify-email')
  @CredentialThrottle()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Verify newly registered email using 6-digit OTP' })
  @ApiResponse({ status: 200, description: 'Email verified successfully' })
  @ApiResponse({ status: 400, description: 'Invalid or expired OTP' })
  public async verifyEmail(
    @Body() payload: VerifyEmailDto,
  ): Promise<{ success: boolean; message: string }> {
    return await this.authService.verifyEmail(payload);
  }

  @Public()
  @Post('owner-register')
  @CredentialThrottle()
  @ApiOperation({
    summary: 'Direct unauthenticated owner registration with OWN OTP',
  })
  @ApiResponse({ status: 201, type: OwnerRegisterResponseDto })
  @ApiResponse({ status: 409, description: 'Email already exists' })
  public async registerOwner(
    @Body() payload: OwnerRegisterDto,
  ): Promise<OwnerRegisterResponseDto> {
    return await this.authService.registerOwner(payload);
  }

  @Public()
  @Post('sign-in')
  @CredentialThrottle()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Sign in with platform audience isolation' })
  @ApiResponse({ status: 200, type: SignInResponseDto })
  @ApiResponse({
    status: 401,
    type: SignInRefusedDto,
    description: 'Invalid/unverified/blocked user',
  })
  @ApiResponse({ status: 403, description: 'Role not allowed on audience' })
  public async signIn(
    @Body() payload: SignInRequestDto,
  ): Promise<SignInResponseDto> {
    return await this.authService.signIn(payload);
  }

  @Public()
  @Post('unlock-requests')
  @CredentialThrottle()
  @ApiOperation({ summary: 'Ask the admin to unlock a blocked account' })
  @ApiResponse({ status: 201, type: UnlockRequestDto })
  @ApiResponse({ status: 400, description: 'Missing or too long message' })
  @ApiResponse({ status: 401, description: 'Invalid or unverified user' })
  @ApiResponse({ status: 409, description: 'Not blocked, or already asked' })
  public async requestUnlock(
    @Body() payload: RequestAccountUnlockDto,
  ): Promise<UnlockRequestDto> {
    return await this.authService.requestUnlock(payload);
  }

  @Public()
  @Post('refresh-token')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Refresh access token preserving original audience',
  })
  @ApiResponse({ status: 200, type: SignInResponseDto })
  @ApiResponse({ status: 401, description: 'Invalid or revoked refresh token' })
  public async refreshToken(
    @Body() payload: RefreshTokenRequestDto,
  ): Promise<SignInResponseDto> {
    return await this.authService.refreshToken(payload.refreshToken);
  }

  @Public()
  @Get('health')
  @ApiOperation({ summary: 'Health check' })
  public async healthCheck(): Promise<{ status: string }> {
    await this.authService.pingDatabase();
    return { status: 'OK' };
  }

  @Public()
  @Post('reset-password')
  @CredentialThrottle()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Reset password using verified RESET token' })
  @ApiResponse({ status: 200, description: 'Password reset successfully' })
  @ApiResponse({ status: 400, description: 'Invalid password or reset token' })
  public async resetPassword(
    @Body() payload: ResetPasswordDto,
  ): Promise<{ message: string }> {
    await this.authService.resetPassword(payload);
    return { message: 'Password reset successfully' };
  }

  @Public()
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Idempotent logout revoking access/refresh jti' })
  @ApiResponse({ status: 200, description: 'Logged out successfully' })
  public async logout(
    @Headers('authorization') authorization: string | undefined,
    @Body() body: LogoutRequestDto,
  ): Promise<{ message: string }> {
    const accessToken = (authorization ?? '').replace(/^Bearer\s+/i, '').trim();
    await this.authService.logout(
      accessToken,
      body?.refreshToken,
      body?.deviceToken,
    );
    return { message: 'Logged out successfully' };
  }
}
