import { UserRole } from '@/assets/enum/user.enum';
import { Role } from '@/common/decorators/role.decorator';
import { Audience } from '@/common/decorators/audience.decorator';
import { Controller, Get, Param, ParseIntPipe, Query } from '@nestjs/common';
import { ApiOperation, ApiResponse } from '@nestjs/swagger';
import { ManagedLocationDetailDto } from '@/dtos/location-unlock.dto';
import { ManagedLocationsQueryDto } from '@/dtos/location/getLocations.dto';
import { AdminLocationListResponseDto } from '@/dtos/admin/location.dto';
import { LocationService } from '@/services/admin/location.service';

@Controller('admin/locations')
@Role(UserRole.ADMIN)
@Audience('cms')
export class LocationController {
  constructor(private readonly locationService: LocationService) {}

  @Get()
  public async getAllLocations(
    @Query() query: ManagedLocationsQueryDto,
  ): Promise<AdminLocationListResponseDto> {
    return await this.locationService.getAllLocations(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Any location, also when closed' })
  @ApiResponse({ status: 200, type: ManagedLocationDetailDto })
  @ApiResponse({ status: 404, description: 'Not found' })
  public async getLocation(
    @Param('id', ParseIntPipe) id: number,
  ): Promise<ManagedLocationDetailDto> {
    return await this.locationService.getLocation(id);
  }
}
