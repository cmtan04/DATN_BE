import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import {
  UpdateCurrentUserRequestDto,
  User as UserDto,
} from '@/dtos/user/user.dto';
import { OwnerRequestDto } from '@/dtos/user/ownerRequest.dto';
import { UserService } from '@/services/user.service';
import { User } from '@/common/decorators/user.decorator';
import { Role } from '@/common/decorators/role.decorator';
import { Audience } from '@/common/decorators/audience.decorator';
import { CredentialThrottle } from '@/common/throttle.config';
import { UserRole } from '@/assets/enum/user.enum';
import { ChangePasswordDto } from '@/dtos/auth/changePassword.dto';

@ApiTags('Users')
@ApiBearerAuth()
@Controller('users')
export class UserController {
  constructor(private readonly userService: UserService) {}

  @Get('me')
  @ApiOperation({ summary: 'Get authenticated user profile' })
  @ApiResponse({ status: 200, type: UserDto })
  public async getCurrentUser(@User('id') userId: number): Promise<UserDto> {
    return await this.userService.getCurrentUser(userId);
  }

  @Patch('me')
  @ApiOperation({ summary: 'Update authenticated user profile' })
  @ApiResponse({ status: 200, type: UserDto })
  @ApiResponse({ status: 400, description: 'Validation error' })
  public async updateCurrentUser(
    @User('id') userId: number,
    @Body() payload: UpdateCurrentUserRequestDto,
  ): Promise<UserDto> {
    return await this.userService.updateCurrentUser(userId, payload);
  }

  @Post('me/owner-request')
  @Role(UserRole.USER)
  @Audience('client')
  @ApiOperation({
    summary: 'Submit owner upgrade application for authenticated customer',
  })
  @ApiResponse({ status: 201, type: UserDto })
  @ApiResponse({
    status: 409,
    description: 'Active or approved owner application already exists',
  })
  public async submitOwnerRequest(
    @User('id') userId: number,
    @Body() payload: OwnerRequestDto,
  ): Promise<UserDto> {
    return await this.userService.submitOwnerRequest(userId, payload);
  }

  @Post('me/change-password')
  @CredentialThrottle()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Change authenticated user password' })
  @ApiResponse({ status: 200, description: 'Password changed successfully' })
  @ApiResponse({
    status: 400,
    description: 'Wrong current password or weak/mismatched new password',
  })
  public async changePassword(
    @Body() payload: ChangePasswordDto,
    @User('id') userId: number,
  ): Promise<{ message: string }> {
    await this.userService.changePassword(payload, userId);
    return { message: 'Password changed successfully' };
  }
}
