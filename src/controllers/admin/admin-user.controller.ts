import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@/assets/enum/user.enum';
import { Role } from '@/common/decorators/role.decorator';
import { Audience } from '@/common/decorators/audience.decorator';
import { User } from '@/common/decorators/user.decorator';
import { AdminUserService } from '@/services/admin/admin-user.service';
import {
  AdminUserListQueryDto,
  UpdateUserStatusRequestDto,
} from '@/dtos/admin/user.dto';

@ApiTags('Admin Users')
@ApiBearerAuth()
@Controller('admin/users')
@Role(UserRole.ADMIN)
@Audience('cms')
export class AdminUserController {
  constructor(private readonly adminUserService: AdminUserService) {}

  @Get()
  public async getUsers(@Query() query: AdminUserListQueryDto) {
    return await this.adminUserService.getUsers(query);
  }

  @Patch(':id/status')
  public async updateUserStatus(
    @User('id') adminId: number,
    @Param('id', ParseIntPipe) targetUserId: number,
    @Body() payload: UpdateUserStatusRequestDto,
  ) {
    return await this.adminUserService.updateUserStatus(
      adminId,
      targetUserId,
      payload,
    );
  }
}
