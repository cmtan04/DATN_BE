import { Body, Controller, Param, ParseIntPipe, Post } from '@nestjs/common';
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
import {
  CreateUnlockRequestDto,
  UnlockRequestDto,
} from '@/dtos/location-unlock.dto';
import { LocationUnlockService } from '@/services/location-unlock.service';

@ApiTags('Owner Unlock Requests')
@ApiBearerAuth()
@Controller('owner/location/:id/unlock-requests')
@Role(UserRole.OWNER)
@Audience('cms')
export class OwnerUnlockController {
  constructor(private readonly unlocks: LocationUnlockService) {}

  @Post()
  @ApiOperation({ summary: 'Ask the admin to unlock a location' })
  @ApiResponse({ status: 201, type: UnlockRequestDto })
  @ApiResponse({ status: 400, description: 'Missing or too long message' })
  @ApiResponse({ status: 403, description: 'Not the owner' })
  @ApiResponse({ status: 404, description: 'Not found' })
  @ApiResponse({ status: 409, description: 'Not locked, or already asked' })
  public async ask(
    @User('id') ownerId: number,
    @Param('id', ParseIntPipe) locationId: number,
    @Body() { message }: CreateUnlockRequestDto,
  ): Promise<UnlockRequestDto> {
    return await this.unlocks.ask(ownerId, locationId, message);
  }
}
