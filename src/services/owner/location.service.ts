import { Injectable } from '@nestjs/common';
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
