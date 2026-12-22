import {
  Controller,
  Get,
  Post,
  Param,
  ParseIntPipe,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import {
  GetLocationsQueryDto,
  GetLocationsResponseDto,
  GetLocationDetailResponseDto,
  GetLocationTypeResponseDto,
} from '@/dtos/location/getLocations.dto';
import { LocationService } from '@/services/location.service';
import { Public } from '@/common/decorators/public.decorator';
import { User } from '@/common/decorators/user.decorator';

@ApiTags('Locations')
@Controller('locations')
export class LocationController {
  constructor(private readonly locationService: LocationService) {}

  @Get()
  @Public()
  @ApiOperation({
    summary: 'Search public locations or retrieve signed-in user favourites',
  })
  @ApiResponse({ status: 200, type: GetLocationsResponseDto })
  @ApiResponse({ status: 400, description: 'Invalid filter query parameters' })
  @ApiResponse({
    status: 401,
    description: 'Authentication required when isFavourite=true',
  })
  public async getLocations(
    @Query() query: GetLocationsQueryDto,
    @User('id') userId?: number,
  ): Promise<GetLocationsResponseDto> {
    return await this.locationService.getLocations(query, userId);
  }

  @Get('location-types')
  @Public()
  @ApiOperation({ summary: 'List all location types' })
  @ApiResponse({ status: 200, type: [GetLocationTypeResponseDto] })
  public async getLocationTypes(): Promise<GetLocationTypeResponseDto[]> {
    return await this.locationService.getLocationTypes();
  }

  @Get(':id')
  @Public()
  @ApiOperation({ summary: 'Get active, unlocked location details' })
  @ApiResponse({ status: 200, type: GetLocationDetailResponseDto })
  @ApiResponse({ status: 400, description: 'Invalid location ID' })
  @ApiResponse({
    status: 404,
    description: 'Location not found, inactive, or locked',
  })
  public async getLocationDetail(
    @Param('id', ParseIntPipe) id: number,
    @User('id') userId?: number,
  ): Promise<GetLocationDetailResponseDto> {
    return await this.locationService.getLocationDetail(id, userId);
  }

  @Get(':id/related')
  @Public()
  @ApiOperation({ summary: 'Get related active, unlocked locations' })
  @ApiResponse({ status: 200, type: GetLocationsResponseDto })
  @ApiResponse({ status: 400, description: 'Invalid location ID' })
  @ApiResponse({
    status: 404,
    description: 'Source location not found, inactive, or locked',
  })
  public async getRelatedLocations(
    @Param('id', ParseIntPipe) id: number,
    @User('id') userId?: number,
  ): Promise<GetLocationsResponseDto> {
    return await this.locationService.getRelatedLocations(id, userId);
  }

  @Post(':id/toggle-favourite')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Toggle favourite status for a location' })
  @ApiResponse({
    status: 201,
    description: 'Updated favourite status',
    schema: { example: { isFavourite: true } },
  })
  @ApiResponse({ status: 400, description: 'Invalid location ID' })
  @ApiResponse({ status: 401, description: 'Authentication required' })
  @ApiResponse({
    status: 404,
    description: 'Location not found, inactive, or locked when adding',
  })
  public async toggleFavouriteLocation(
    @Param('id', ParseIntPipe) locationId: number,
    @User('id') userId: number,
  ): Promise<{ isFavourite: boolean }> {
    return await this.locationService.toggleFavouriteLocation(
      userId,
      locationId,
    );
  }
}
