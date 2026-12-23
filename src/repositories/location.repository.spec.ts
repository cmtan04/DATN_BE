import { LocationRepository } from './location.repository';
import { DataSource } from 'typeorm';
import { GetLocationsQueryDto } from '@/dtos/location/getLocations.dto';

function createMockQueryBuilder() {
  const qb: Record<string, jest.Mock> = {};
  const chain = () => qb;
  qb.leftJoin = jest.fn(chain);
  qb.innerJoin = jest.fn(chain);
  qb.select = jest.fn(chain);
  qb.where = jest.fn(chain);
  qb.andWhere = jest.fn(chain);
  qb.orderBy = jest.fn(chain);
  qb.addOrderBy = jest.fn(chain);
  qb.offset = jest.fn(chain);
  qb.limit = jest.fn(chain);
  qb.getCount = jest.fn().mockResolvedValue(0);
  qb.getRawOne = jest.fn().mockResolvedValue(null);
  qb.getRawMany = jest.fn().mockResolvedValue([]);
  return qb;
}

/** Three visible reviews for location 10. */
function createReviewQb() {
  const qb = createMockQueryBuilder();
  qb.addSelect = jest.fn(() => qb);
  qb.groupBy = jest.fn(() => qb);
  qb.getRawMany.mockResolvedValue([{ locationId: 10, total: '3' }]);
  return qb;
}

describe('LocationRepository', () => {
  let repository: LocationRepository;
  let locationQb: ReturnType<typeof createMockQueryBuilder>;
  let locationRepo: Record<string, jest.Mock>;
  let locationMediaRepo: Record<string, jest.Mock>;
  let locationServiceRepo: Record<string, jest.Mock>;
  let locationAddressRepo: Record<string, jest.Mock>;
  let locationTypeRepo: Record<string, jest.Mock>;
  let locationFavouriteRepo: Record<string, jest.Mock>;
  let userDefaultQb: ReturnType<typeof createMockQueryBuilder>;
  let dataSource: {
    getRepository: jest.Mock;
    manager: { exists: jest.Mock };
  };

  beforeEach(() => {
    locationQb = createMockQueryBuilder();
    userDefaultQb = createMockQueryBuilder();

    locationRepo = {
      createQueryBuilder: jest.fn(() => locationQb),
      findOne: jest.fn(),
      exists: jest.fn(),
    };
    locationMediaRepo = { find: jest.fn().mockResolvedValue([]) };
    locationServiceRepo = {
      createQueryBuilder: jest.fn(() => createMockQueryBuilder()),
    };
    locationAddressRepo = { findOne: jest.fn().mockResolvedValue(null) };
    locationTypeRepo = { findOne: jest.fn().mockResolvedValue(null) };
    locationFavouriteRepo = {
      findOne: jest.fn().mockResolvedValue(null),
      exists: jest.fn().mockResolvedValue(false),
      save: jest.fn(),
      delete: jest.fn(),
    };

    dataSource = {
      manager: { exists: jest.fn().mockResolvedValue(false) },
      getRepository: jest.fn((entity: unknown) => {
        if (entity === 'tb_user_default') {
          return { createQueryBuilder: jest.fn(() => userDefaultQb) };
        }
        return {
          exists: jest.fn(),
          createQueryBuilder: jest.fn(createReviewQb),
        };
      }),
    };

    repository = new LocationRepository(dataSource as unknown as DataSource);
    const mutableRepo = repository as unknown as Record<string, unknown>;
    mutableRepo.location = locationRepo;
    mutableRepo.locationMedia = locationMediaRepo;
    mutableRepo.locationService = locationServiceRepo;
    mutableRepo.locationAddress = locationAddressRepo;
    mutableRepo.locationType = locationTypeRepo;
    mutableRepo.locationFavourite = locationFavouriteRepo;
  });

  describe('getLocations (UC-03.1 & UC-03.5)', () => {
    it('enforces isActive = true and isLocked = false on public search and supports name+address keyword and deduplicated ALL serviceIds', async () => {
      locationQb.getCount.mockResolvedValue(1);
      locationQb.getRawMany.mockResolvedValue([
        {
          id: 10,
          name: 'Đà Lạt Villa',
          description: 'View đồi thông',
          price: 900000,
          priceUnit: 'VND',
          area: 60,
          maxGuestCount: 4,
          averageRating: 4.9,
          isFavourite: 1,
          isActive: 1,
          isLocked: 0,
          addressId: 2,
          fullAddress: '10 Trần Hưng Đạo, Đà Lạt',
          lat: 11.94,
          lng: 108.44,
          typeId: 1,
          typeName: 'Villa',
          typeCode: 'VILLA',
          typeUnit: 'căn',
        },
      ]);
      locationMediaRepo.find.mockResolvedValue([
        { id: 5, locationId: 10, type: 'IMAGE', url: 'https://img/1.jpg' },
      ]);

      const query: GetLocationsQueryDto = {
        page: 1,
        limit: 10,
        keyword: 'Đà Lạt',
        serviceIds: [2, 5, 2],
        startDate: new Date('2030-05-01'),
        endDate: new Date('2030-05-03'),
      };

      const res = await repository.getLocations(query, 99);

      const whereCalls = locationQb.andWhere.mock.calls.map((c) =>
        String(c[0]),
      );
      expect(
        whereCalls.some((w) => w.includes('location.isActive = :isActive')),
      ).toBe(true);
      expect(
        whereCalls.some((w) => w.includes('location.isLocked = :isLocked')),
      ).toBe(true);
      expect(
        whereCalls.some((w) =>
          w.includes('HAVING COUNT(DISTINCT ls.serviceId) = :serviceIdsCount'),
        ),
      ).toBe(true);
      const serviceParamCall = locationQb.andWhere.mock.calls.find((c) =>
        String(c[0]).includes('serviceIdsCount'),
      );
      expect(serviceParamCall?.[1]).toEqual({
        serviceIds: [2, 5],
        serviceIdsCount: 2,
      });
      expect(res.data[0]).toEqual(
        expect.objectContaining({
          id: 10,
          isActive: true,
          isLocked: false,
          isFavourite: true,
        }),
      );
    });

    it('keeps inactive/locked saved favourites visible with flags when isFavourite=true', async () => {
      locationQb.getCount.mockResolvedValue(1);
      locationQb.getRawMany.mockResolvedValue([
        {
          id: 11,
          name: 'Locked Stay',
          description: null,
          price: 500000,
          priceUnit: 'VND',
          area: 30,
          maxGuestCount: 2,
          averageRating: 4.5,
          isFavourite: 1,
          isActive: 0,
          isLocked: 1,
          addressId: 3,
          fullAddress: 'Ha Noi',
          lat: 21.02,
          lng: 105.85,
          typeId: 1,
          typeName: 'Room',
          typeCode: 'ROOM',
          typeUnit: 'phòng',
        },
      ]);

      const res = await repository.getLocations(
        { page: 1, limit: 10, isFavourite: true },
        99,
      );

      const whereCalls = locationQb.andWhere.mock.calls.map((c) =>
        String(c[0]),
      );
      expect(
        whereCalls.some((w) => w.includes('location.isActive = :isActive')),
      ).toBe(false);
      expect(
        whereCalls.some((w) => w.includes('location.isLocked = :isLocked')),
      ).toBe(false);
      expect(res.data[0]).toEqual(
        expect.objectContaining({
          id: 11,
          isActive: false,
          isLocked: true,
          isFavourite: true,
        }),
      );
    });
  });

  describe('getLocationDetail & findRelatedLocations (UC-03.2)', () => {
    it('returns null for inactive or locked location detail', async () => {
      locationRepo.findOne.mockResolvedValue({
        id: 1,
        isActive: false,
        isLocked: false,
      });
      await expect(repository.getLocationDetail(1, 5)).resolves.toBeNull();

      locationRepo.findOne.mockResolvedValue({
        id: 2,
        isActive: true,
        isLocked: true,
      });
      await expect(repository.getLocationDetail(2, 5)).resolves.toBeNull();

      locationRepo.findOne.mockResolvedValue({
        id: 3,
        ownerId: 9,
        isActive: true,
        isLocked: false,
      });
      dataSource.manager.exists.mockResolvedValue(true);
      await expect(repository.getLocationDetail(3, 5)).resolves.toBeNull();
    });

    it('returns full detail fields including owner, pricing, capacity, and flags', async () => {
      locationRepo.findOne.mockResolvedValue({
        id: 1,
        name: 'Studio Ho Tay',
        description: 'Dep',
        ownerId: 20,
        price: 700000,
        hourlyPrice: 120000,
        nightlyPrice: 700000,
        minHours: 2,
        bufferMinutes: 30,
        quantity: 4,
        priceUnit: 'VND',
        area: 40,
        maxGuestCount: 3,
        averageRating: 4.8,
        isActive: true,
        isLocked: false,
        createdAt: new Date('2026-12-01'),
        locationAddressId: 3,
        locationTypeId: 2,
      });
      userDefaultQb.getRawOne.mockResolvedValue({
        id: 20,
        fullName: 'Chu Nha',
        phoneNumber: '0901234567',
        avatarUrl: 'https://img/owner.jpg',
      });

      const detail = await repository.getLocationDetail(1, 5);

      expect(detail).toEqual(
        expect.objectContaining({
          id: 1,
          quantity: 4,
          hourlyPrice: 120000,
          nightlyPrice: 700000,
          minHours: 2,
          bufferMinutes: 30,
          isActive: true,
          isLocked: false,
          owner: {
            id: 20,
            fullName: 'Chu Nha',
            phoneNumber: '0901234567',
            avatarUrl: 'https://img/owner.jpg',
          },
        }),
      );
    });

    it('returns null from findRelatedLocations when source location is missing/inactive/locked', async () => {
      locationQb.getRawOne.mockResolvedValue(null);
      await expect(repository.findRelatedLocations(99, 1)).resolves.toBeNull();
    });
  });
});
