import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ManagedLocationDetailDto } from '@/dtos/location-unlock.dto';
import { LocationRepository } from '@/repositories/location.repository';
import {
  GetLocationsResponseDto,
  ManagedLocationsQueryDto,
} from '@/dtos/location/getLocations.dto';
import {
  CreateLocationRequestDto,
  CreateLocationResponseDto,
} from '@/dtos/location/createLocation.dto';
import { UpdateLocationRequestDto } from '@/dtos/location/updateLocation.dto';
import { TBLocation } from '@/entities/location/location.entity';
import { IsolationLevel, Transactional } from 'typeorm-transactional';

@Injectable()
export class LocationService {
  constructor(private readonly locationRepository: LocationRepository) {}

  public async getOwnerLocations(
    ownerId: number,
    filter: ManagedLocationsQueryDto,
  ): Promise<GetLocationsResponseDto> {
    return await this.locationRepository.getLocations(
      filter,
      undefined,
      ownerId,
    );
  }

  public async getLocation(
    ownerId: number,
    id: number,
  ): Promise<ManagedLocationDetailDto> {
    const owner = await this.locationRepository.findOwnerIdByLocationId(id);
    if (owner !== null && owner !== ownerId)
      throw new ForbiddenException('Địa điểm này không phải của bạn');
    const location = await this.locationRepository.getManagedLocationDetail(id);
    if (!location) throw new NotFoundException('Không tìm thấy địa điểm');
    return location;
  }

  @Transactional()
  public async createLocation(
    ownerId: number,
    payload: CreateLocationRequestDto,
  ): Promise<CreateLocationResponseDto> {
    return await this.locationRepository.createLocation({
      ...payload,
      ownerId,
    });
  }

  // READ COMMITTED: after waiting for the lock it must see the newest bookings.
  @Transactional({ isolationLevel: IsolationLevel.READ_COMMITTED })
  public async updateLocation(
    ownerId: number,
    locationId: number,
    payload: UpdateLocationRequestDto,
  ): Promise<TBLocation> {
    return await this.locationRepository.updateOwnerLocation(
      locationId,
      ownerId,
      payload,
    );
  }
}
