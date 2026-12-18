import {
  BadRequestException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import {
  GetLocationsQueryDto,
  GetLocationsResponseDto,
  GetLocationDetailResponseDto,
  GetLocationTypeResponseDto,
} from '@/dtos/location/getLocations.dto';
import { LocationRepository } from '@/repositories/location.repository';

const DEFAULT_SEARCH_RADIUS_KM = 10;

@Injectable()
export class LocationService {
  constructor(private readonly locationRepository: LocationRepository) {}

  public async getLocations(
    query: GetLocationsQueryDto,
    userId?: number,
  ): Promise<GetLocationsResponseDto> {
    if (query.isFavourite === true && userId === undefined) {
      throw new UnauthorizedException(
        'Authentication required to view favourite locations',
      );
    }

    if (
      query.minPrice !== undefined &&
      query.maxPrice !== undefined &&
      query.minPrice > query.maxPrice
    ) {
      throw new BadRequestException(
        'minPrice must be less than or equal to maxPrice',
      );
    }

    if (
      query.minArea !== undefined &&
      query.maxArea !== undefined &&
      query.minArea > query.maxArea
    ) {
      throw new BadRequestException(
        'minArea must be less than or equal to maxArea',
      );
    }

    const hasLat = query.lat !== undefined;
    const hasLng = query.lng !== undefined;
    if (hasLat !== hasLng) {
      throw new BadRequestException(
        'Both lat and lng must be provided together',
      );
    }

    if (query.radiusKm !== undefined && (!hasLat || !hasLng)) {
      throw new BadRequestException(
        'lat and lng must be provided when radiusKm is specified',
      );
    }

    const normalizedFilter: GetLocationsQueryDto =
      hasLat && hasLng && query.radiusKm === undefined
        ? { ...query, radiusKm: DEFAULT_SEARCH_RADIUS_KM }
        : query;

    return await this.locationRepository.getLocations(normalizedFilter, userId);
  }

  public async getLocationDetail(
    id: number,
    userId?: number,
  ): Promise<GetLocationDetailResponseDto> {
    if (id <= 0) {
      throw new BadRequestException('Invalid location ID');
    }
    const detail = await this.locationRepository.getLocationDetail(id, userId);
    if (!detail) {
      throw new NotFoundException('Location not found');
    }
    return detail;
  }

  public async getLocationTypes(): Promise<GetLocationTypeResponseDto[]> {
    return await this.locationRepository.getAllLocationTypes();
  }

  public async getRelatedLocations(
    id: number,
    userId?: number,
  ): Promise<GetLocationsResponseDto> {
    if (id <= 0) {
      throw new BadRequestException('Invalid location ID');
    }
    const related = await this.locationRepository.findRelatedLocations(
      id,
      userId,
    );
    if (!related) {
      throw new NotFoundException('Location not found');
    }
    return related;
  }

  public async toggleFavouriteLocation(
    userId: number,
    locationId: number,
  ): Promise<{ isFavourite: boolean }> {
    if (locationId <= 0) {
      throw new BadRequestException('Invalid location ID');
    }

    const alreadyFavourited =
      await this.locationRepository.isLocationFavourited(userId, locationId);
    if (!alreadyFavourited) {
      const available =
        await this.locationRepository.isPublicLocationAvailable(locationId);
      if (!available) {
        throw new NotFoundException('Location not found');
      }
    }

    return await this.locationRepository.toggleFavouriteLocation(
      userId,
      locationId,
    );
  }
}
