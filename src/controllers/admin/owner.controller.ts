import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { OwnerService } from '@/services/admin/owner.service';
import { OwnerRevocationService } from '@/services/admin/owner-revocation.service';
import {
  AdminOwnerListQueryDto,
  AdminOwnerListResponseDto,
  AdminOwnerResponseDto,
  OwnerRevocationPreviewDto,
  RevokeOwnerRequestDto,
  RevokeOwnerResponseDto,
  UpdateOwnerStatusRequestDto,
} from '@/dtos/admin/owner.dto';
import { User } from '@/common/decorators/user.decorator';
import { UserRole } from '@assets/enum/user.enum';
import { Role } from '@/common/decorators/role.decorator';
import { Audience } from '@/common/decorators/audience.decorator';

@Controller('admin')
@ApiTags('Admin')
@Role(UserRole.ADMIN)
@Audience('cms')
export class OwnerController {
  constructor(
    private readonly ownerService: OwnerService,
    private readonly revocations: OwnerRevocationService,
  ) {}

  @Get('/owners')
  public async getOwners(
    @User('role') adminRole: UserRole,
    @Query() query: AdminOwnerListQueryDto,
  ): Promise<AdminOwnerListResponseDto> {
    return await this.ownerService.getOwners(adminRole, query);
  }

  @Patch('/owners/:userId/status')
  public async updateOwnerStatus(
    @User('role') adminRole: UserRole,
    @Param('userId', ParseIntPipe) userId: number,
    @Body() payload: UpdateOwnerStatusRequestDto,
    @User('id') adminId: number,
  ): Promise<AdminOwnerResponseDto> {
    return await this.ownerService.updateOwnerStatus(
      adminRole,
      userId,
      payload,
      adminId,
    );
  }

  @Get('/owners/:userId/revocation')
  @ApiOperation({ summary: 'What removing the owner role would meet' })
  @ApiResponse({ status: 200, type: OwnerRevocationPreviewDto })
  @ApiResponse({ status: 400, description: 'Not an owner' })
  @ApiResponse({ status: 404, description: 'User not found' })
  public async previewRevocation(
    @Param('userId', ParseIntPipe) userId: number,
  ): Promise<OwnerRevocationPreviewDto> {
    return await this.revocations.preview(userId);
  }

  @Post('/owners/:userId/revoke')
  @HttpCode(200)
  @ApiOperation({ summary: 'Turn an owner back into a customer' })
  @ApiResponse({ status: 200, type: RevokeOwnerResponseDto })
  @ApiResponse({ status: 400, description: 'Bad reason, or not an owner' })
  @ApiResponse({ status: 404, description: 'User not found' })
  @ApiResponse({
    status: 409,
    description: 'Unfinished bookings or payouts, listed in `blockers`',
  })
  public async revoke(
    @Param('userId', ParseIntPipe) userId: number,
    @Body() { reason }: RevokeOwnerRequestDto,
    @User('id') adminId: number,
  ): Promise<RevokeOwnerResponseDto> {
    return await this.revocations.revoke(userId, reason, adminId);
  }
}
