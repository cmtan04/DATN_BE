import { Injectable, NotFoundException } from '@nestjs/common';
import { LocationRepository } from '@/repositories/location.repository';
import { ManagedLocationsQueryDto } from '@/dtos/location/getLocations.dto';
import { ManagedLocationDetailDto } from '@/dtos/location-unlock.dto';
import { AdminLocationListResponseDto } from '@/dtos/admin/location.dto';

@Injectable()
export class LocationService {
  constructor(private readonly locationRepository: LocationRepository) {}

  public async getAllLocations(
    filter: ManagedLocationsQueryDto,
  ): Promise<AdminLocationListResponseDto> {
    return await this.locationRepository.getAdminLocations(filter);
  }

  public async getLocation(id: number): Promise<ManagedLocationDetailDto> {
    const location = await this.locationRepository.getManagedLocationDetail(id);
    if (!location) throw new NotFoundException('Không tìm thấy địa điểm');
    return location;
  }
}
