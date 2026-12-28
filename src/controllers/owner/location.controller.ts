import { UserRole } from '@/assets/enum/user.enum';
import { Role } from '@/common/decorators/role.decorator';
import { Audience } from '@/common/decorators/audience.decorator';
import { User } from '@/common/decorators/user.decorator';
import {
  CreateLocationRequestDto,
  CreateLocationResponseDto,
} from '@/dtos/location/createLocation.dto';
import { UpdateLocationRequestDto } from '@/dtos/location/updateLocation.dto';
import {
  ManagedLocationsQueryDto,
  GetLocationsResponseDto,
} from '@/dtos/location/getLocations.dto';
import { ManagedLocationDetailDto } from '@/dtos/location-unlock.dto';
import { TBLocation } from '@/entities/location/location.entity';
import { LocationService } from '@/services/owner/location.service';
import { ApiOperation, ApiResponse } from '@nestjs/swagger';
import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';

@Controller('owner/location')
@Role(UserRole.OWNER)
@Audience('cms')
export class LocationController {
  constructor(private readonly locationService: LocationService) {}
  @Post()
  public async createLocation(
    @User('id') ownerId: number,
    @Body() payload: CreateLocationRequestDto,
  ): Promise<CreateLocationResponseDto> {
    return await this.locationService.createLocation(ownerId, payload);
  }

  @Get()
  public async getOwnerLocations(
    @Query() query: ManagedLocationsQueryDto,
    @User('id') ownerId: number,
  ): Promise<GetLocationsResponseDto> {
    return await this.locationService.getOwnerLocations(ownerId, query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'One location of the owner, also when closed' })
  @ApiResponse({ status: 200, type: ManagedLocationDetailDto })
  @ApiResponse({ status: 403, description: 'Not the owner' })
  @ApiResponse({ status: 404, description: 'Not found' })
  public async getLocation(
    @User('id') ownerId: number,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<ManagedLocationDetailDto> {
    return await this.locationService.getLocation(ownerId, id);
  }

  @Patch(':id')
  public async updateLocation(
    @User('id') ownerId: number,
    @Param('id', ParseIntPipe) locationId: number,
    @Body() payload: UpdateLocationRequestDto,
  ): Promise<TBLocation> {
    return await this.locationService.updateLocation(
      ownerId,
      locationId,
      payload,
    );
  }
}
