import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { UserRole } from '@/assets/enum/user.enum';
import { Audience } from '@/common/decorators/audience.decorator';
import { Role } from '@/common/decorators/role.decorator';
import { User } from '@/common/decorators/user.decorator';
import { AccountUnlockRequestsResponseDto } from '@/dtos/account-unlock.dto';
import {
  GetUnlockRequestsDto,
  RejectUnlockRequestDto,
  UnlockRequestDto,
} from '@/dtos/location-unlock.dto';
import { AccountUnlockService } from '@/services/account-unlock.service';

@ApiTags('Admin Account Unlock Requests')
@ApiBearerAuth()
@Controller('admin/account-unlock-requests')
@Role(UserRole.ADMIN)
@Audience('cms')
export class AdminAccountUnlockController {
  constructor(private readonly unlocks: AccountUnlockService) {}

  @Get()
  @ApiOperation({ summary: 'Unlock requests; waiting ones oldest first' })
  @ApiResponse({ status: 200, type: AccountUnlockRequestsResponseDto })
  @ApiResponse({ status: 400, description: 'Invalid filter' })
  public async getRequests(
    @Query() query: GetUnlockRequestsDto,
  ): Promise<AccountUnlockRequestsResponseDto> {
    return await this.unlocks.getRequests(query);
  }

  @Patch(':id/reject')
  @ApiOperation({
    summary: 'Reject a request; unlocking the account accepts it',
  })
  @ApiResponse({ status: 200, type: UnlockRequestDto })
  @ApiResponse({ status: 400, description: 'Missing or too long reason' })
  @ApiResponse({ status: 404, description: 'Not found' })
  @ApiResponse({ status: 409, description: 'Already decided' })
  public async reject(
    @Param('id', ParseIntPipe) id: number,
    @User('id') adminId: number,
    @Body() { reason }: RejectUnlockRequestDto,
  ): Promise<UnlockRequestDto> {
    return await this.unlocks.reject(id, adminId, reason);
  }
}
