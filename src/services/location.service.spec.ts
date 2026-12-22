import {
  BadRequestException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { LocationService } from './location.service';
import { LocationRepository } from '@/repositories/location.repository';
import {
  GetLocationDetailResponseDto,
  GetLocationsQueryDto,
  GetLocationsResponseDto,
} from '@/dtos/location/getLocations.dto';

describe('LocationService', () => {
  let service: LocationService;
  let repository: jest.Mocked<LocationRepository>;

  const emptyList: GetLocationsResponseDto = {
    data: [],
    meta: { page: 1, limit: 10, total: 0, totalPages: 0 },
  };

  beforeEach(() => {
    repository = {
      getLocations: jest.fn().mockResolvedValue(emptyList),
      getLocationDetail: jest.fn(),
      getAllLocationTypes: jest.fn().mockResolvedValue([]),
      findRelatedLocations: jest.fn().mockResolvedValue(emptyList),
      locationExists: jest.fn(),
      isPublicLocationAvailable: jest.fn(),
      isLocationFavourited: jest.fn(),
      toggleFavouriteLocation: jest.fn(),
    } as unknown as jest.Mocked<LocationRepository>;

    service = new LocationService(repository);
  });

  describe('getLocations (UC-03.1 & UC-03.5)', () => {
    it('throws UnauthorizedException when isFavourite=true without userId', async () => {
      const query = {
        page: 1,
        limit: 10,
        isFavourite: true,
      } as GetLocationsQueryDto;

      await expect(service.getLocations(query, undefined)).rejects.toThrow(
        UnauthorizedException,
      );
      expect(repository.getLocations).not.toHaveBeenCalled();
    });

    it('rejects contradictory minPrice > maxPrice or minArea > maxArea with BadRequestException', async () => {
      await expect(
        service.getLocations({
          page: 1,
          limit: 10,
          minPrice: 500,
          maxPrice: 100,
        }),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.getLocations({ page: 1, limit: 10, minArea: 80, maxArea: 30 }),
      ).rejects.toThrow(BadRequestException);
      expect(repository.getLocations).not.toHaveBeenCalled();
    });

    it('rejects partial coordinates and defaults radiusKm to 10 when lat+lng are provided', async () => {
      await expect(
        service.getLocations({ page: 1, limit: 10, lat: 21.02 }),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.getLocations({ page: 1, limit: 10, radiusKm: 5 }),
      ).rejects.toThrow(BadRequestException);

      await service.getLocations({
        page: 1,
        limit: 10,
        lat: 21.02,
        lng: 105.85,
      });

      expect(repository.getLocations).toHaveBeenCalledWith(
        expect.objectContaining({ lat: 21.02, lng: 105.85, radiusKm: 10 }),
        undefined,
      );
    });
  });

  describe('getLocationDetail & getRelatedLocations (UC-03.2)', () => {
    it('throws NotFoundException when detail is missing, inactive, or locked', async () => {
      repository.getLocationDetail.mockResolvedValue(null);

      await expect(service.getLocationDetail(99, 1)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('returns detail when active and unlocked', async () => {
      const detail = {
        id: 1,
        name: 'Homestay Ho Tay',
        quantity: 3,
        hourlyPrice: 150000,
        nightlyPrice: 800000,
        minHours: 2,
        bufferMinutes: 30,
        isActive: true,
        isLocked: false,
      } as GetLocationDetailResponseDto;
      repository.getLocationDetail.mockResolvedValue(detail);

      await expect(service.getLocationDetail(1, 5)).resolves.toEqual(detail);
    });

    it('throws NotFoundException when related source location is unavailable', async () => {
      repository.findRelatedLocations.mockResolvedValue(null);

      await expect(service.getRelatedLocations(44, 1)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('toggleFavouriteLocation (UC-03.4)', () => {
    it('allows removing an already-saved favourite even if location is inactive or locked', async () => {
      repository.isLocationFavourited.mockResolvedValue(true);
      repository.toggleFavouriteLocation.mockResolvedValue({
        isFavourite: false,
      });

      const result = await service.toggleFavouriteLocation(7, 10);

      expect(result).toEqual({ isFavourite: false });
      expect(repository.isPublicLocationAvailable).not.toHaveBeenCalled();
    });

    it('rejects adding a new favourite when location is missing, inactive, or locked', async () => {
      repository.isLocationFavourited.mockResolvedValue(false);
      repository.isPublicLocationAvailable.mockResolvedValue(false);

      await expect(service.toggleFavouriteLocation(7, 10)).rejects.toThrow(
        NotFoundException,
      );
      expect(repository.toggleFavouriteLocation).not.toHaveBeenCalled();
    });

    it('adds a new favourite when location is active and unlocked', async () => {
      repository.isLocationFavourited.mockResolvedValue(false);
      repository.isPublicLocationAvailable.mockResolvedValue(true);
      repository.toggleFavouriteLocation.mockResolvedValue({
        isFavourite: true,
      });

      await expect(service.toggleFavouriteLocation(7, 10)).resolves.toEqual({
        isFavourite: true,
      });
    });
  });
});
