import { ANY_CASE, contains } from '@/utils/search.util';
import {
  CreateLocationMediaRequestDto,
  CreateLocationRepositoryDto,
} from '@/dtos/location/createLocation.dto';
import { MAX_INT } from '@/common/validators/validators';
import {
  assertIsOwner,
  isOwnerInactive,
  OWNER_ACTIVE_SQL,
} from '@/utils/owner.util';
import {
  UpdateLocationAddressRequestDto,
  UpdateLocationRequestDto,
} from '@/dtos/location/updateLocation.dto';
import { AdminLocationListResponseDto } from '@/dtos/admin/location.dto';
import {
  LocationDto,
  GetLocationsResponseDto,
  GetLocationAddressResponseDto,
  GetLocationDetailResponseDto,
  GetLocationMediaResponseDto,
  GetLocationOwnerResponseDto,
  GetLocationServiceResponseDto,
  GetLocationTypeResponseDto,
  LocationStatus,
  ManagedLocationsQueryDto,
} from '@/dtos/location/getLocations.dto';
import { TBLocationMedia } from '@/entities/location/location_media.entity';
import { TBLocationService } from '@/entities/location/location_service.entity';
import { TBLocationAddress } from '@/entities/location/location-address.entity';
import { TBLocationType } from '@/entities/location/location_type.entity';
import { TBLocationUnlockRequest } from '@/entities/location/location_unlock_request.entity';
import {
  ManagedLocationDetailDto,
  toUnlockRequest,
} from '@/dtos/location-unlock.dto';
import { TBLocation } from '@/entities/location/location.entity';
import { TBService } from '@/entities/service.entity';
import { TBLocationReview } from '@/entities/location/location_review.entity';
import { TBBooking } from '@/entities/booking.entity';
import { BookingStatus } from '@/assets/enum/payment.enum';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  Brackets,
  DataSource,
  In,
  MoreThanOrEqual,
  Not,
  Repository,
  SelectQueryBuilder,
} from 'typeorm';
import { addMinutes, peakRooms, resolveBookingWindow } from '@/utils/date.util';
import { TBLocationFavourite } from '@/entities/location/location_favourite.entity';

type RawLocationRow = Omit<
  LocationDto,
  | 'address'
  | 'type'
  | 'isFavourite'
  | 'thumbnailMedia'
  | 'isActive'
  | 'isLocked'
  | 'reviewCount'
> & {
  addressId: number;
  fullAddress: string;
  province?: string;
  district?: string;
  country?: string;
  lat: number;
  lng: number;
  typeId: number;
  typeName: string;
  typeCode: string;
  typeUnit?: string;
  isFavourite: number | string;
  isActive: number | string | boolean;
  isLocked: number | string | boolean;
};

type RawAdminLocationRow = Omit<RawLocationRow, 'isFavourite'> & {
  ownerId: number | null;
  ownerFullName: string | null;
  ownerPhoneNumber: string | null;
  ownerEmail: string | null;
  ownerAvatarUrl: string | null;
};

@Injectable()
export class LocationRepository {
  constructor(private readonly dataSource: DataSource) {}

  @InjectRepository(TBLocation)
  private readonly location: Repository<TBLocation>;

  @InjectRepository(TBLocationMedia)
  private readonly locationMedia: Repository<TBLocationMedia>;

  @InjectRepository(TBLocationService)
  private readonly locationService: Repository<TBLocationService>;

  @InjectRepository(TBLocationAddress)
  private readonly locationAddress: Repository<TBLocationAddress>;

  @InjectRepository(TBLocationType)
  private readonly locationType: Repository<TBLocationType>;

  @InjectRepository(TBLocationFavourite)
  private readonly locationFavourite: Repository<TBLocationFavourite>;

  private async assertTypeIsOffered(locationTypeId: number): Promise<void> {
    const type = await this.dataSource
      .getRepository(TBLocationType)
      .findOne({ where: { id: locationTypeId } });
    if (!type)
      throw new BadRequestException('Loai hinh dia diem khong ton tai');
    if (!type.isActive)
      throw new BadRequestException('Loại hình địa điểm này đã ngừng sử dụng');
  }

  /**
   * Locks the amenities, so none is deleted before the links are stored. A
   * disabled one is refused unless the location already has it.
   */
  private async assertServicesAreOffered(
    serviceIds: number[],
    locationId?: number,
  ): Promise<void> {
    if (!serviceIds.length) return;
    const services = await this.dataSource.getRepository(TBService).find({
      where: { id: In(serviceIds) },
      order: { id: 'ASC' },
      lock: { mode: 'pessimistic_write' },
    });
    if (services.length !== serviceIds.length)
      throw new BadRequestException('Mot hoac nhieu tien ich khong ton tai');
    const disabled = services.filter((s) => !s.isActive).map((s) => s.id);
    if (!disabled.length) return;
    const owned =
      locationId === undefined
        ? 0
        : await this.locationService.countBy({
            locationId,
            serviceId: In(disabled),
          });
    if (owned !== disabled.length)
      throw new BadRequestException('Một hoặc nhiều tiện ích đã ngừng sử dụng');
  }

  public async locationExists(locationId: number): Promise<boolean> {
    return await this.location.exists({ where: { id: locationId } });
  }

  public async isPublicLocationAvailable(locationId: number): Promise<boolean> {
    const location = await this.location.findOne({
      select: { id: true, ownerId: true },
      where: { id: locationId, isActive: true, isLocked: false },
    });
    return (
      location !== null &&
      !(await isOwnerInactive(this.dataSource.manager, location.ownerId))
    );
  }

  public async isLocationFavourited(
    userId: number,
    locationId: number,
  ): Promise<boolean> {
    return await this.locationFavourite.exists({
      where: { userId, locationId },
    });
  }

  private buildEmptyLocationsResponse(
    page: number,
    limit: number,
  ): GetLocationsResponseDto {
    return {
      data: [],
      meta: {
        page: page,
        limit: limit,
        total: 0,
        totalPages: 0,
      },
    };
  }

  private async getLocationAddress(
    locationId: number,
  ): Promise<GetLocationAddressResponseDto | null> {
    const address = await this.locationAddress.findOne({
      where: { id: locationId },
    });
    if (!address) {
      return null;
    }
    return {
      id: address.id,
      fullAddress: address.fullAddress,
      lat: parseFloat(address.lat.toString()),
      lng: parseFloat(address.lng.toString()),
    };
  }

  private async getLocationServices(
    locationId: number,
  ): Promise<GetLocationServiceResponseDto[]> {
    const locationServices = await this.locationService
      .createQueryBuilder('ls')
      .innerJoin('tb_service', 's', 's.id = ls.serviceId AND s.isActive = 1')
      .select([
        'ls.isFree AS isFree',
        'ls.price AS price',
        'ls.priceUnit AS priceUnit',
        'ls.isActive AS isActive',
        's.name AS name',
      ])
      .where('ls.locationId = :locationId', { locationId })
      .andWhere('ls.isActive = 1') // Chỉ lấy các dịch vụ đang hoạt động
      .addOrderBy('CASE WHEN ls.isFree = 1 THEN 1 ELSE 2 END', 'ASC')
      .addOrderBy('ls.price', 'ASC')
      .getRawMany<GetLocationServiceResponseDto>();

    return locationServices.map((ls) => ({
      name: ls.name,
      isFree: Boolean(ls.isFree),
      price: ls.price ?? undefined,
      priceUnit: ls.priceUnit ?? undefined,
      isActive: Boolean(ls.isActive),
    }));
  }

  private async getLocationType(
    locationTypeId: number,
  ): Promise<GetLocationTypeResponseDto | null> {
    const locationType = await this.locationType.findOne({
      where: { id: locationTypeId },
    });
    if (!locationType) {
      return null;
    }
    return {
      id: locationType.id,
      name: locationType.name,
      code: locationType.code,
      typeUnit: locationType.typeUnit,
      canHaveMultiRoom: Boolean(locationType.canHaveMultiRoom),
      isActive: Boolean(locationType.isActive),
    };
  }

  private async getLocationMedia(
    locationId: number,
  ): Promise<GetLocationMediaResponseDto[]> {
    const media = await this.locationMedia.find({
      where: { locationId },
      order: { displayOrder: 'ASC', id: 'ASC' },
    });
    return media.map((m) => ({
      id: m.id,
      type: m.type,
      url: m.url,
      displayOrder: m.displayOrder,
    }));
  }

  /** First photo of each place; old rows may have no photo number 1, or two. */
  private async getThumbnails(
    locationIds: number[],
  ): Promise<Map<number, Pick<TBLocationMedia, 'id' | 'type' | 'url'>>> {
    const media = await this.locationMedia.find({
      // Both cases: TiDB tells them apart, and old rows are in capitals.
      where: {
        locationId: In(locationIds),
        type: Not(In(['video', 'VIDEO'])),
      },
      order: { displayOrder: 'ASC', id: 'ASC' },
      select: ['id', 'type', 'url', 'locationId', 'displayOrder'],
    });
    const first = new Map<
      number,
      Pick<TBLocationMedia, 'id' | 'type' | 'url'>
    >();
    for (const { id, type, url, locationId } of media)
      if (!first.has(locationId)) first.set(locationId, { id, type, url });
    return first;
  }

  /** Reviews a guest can read; a location without any is not in the map. */
  private async getReviewCounts(
    locationIds: number[],
  ): Promise<Map<number, number>> {
    const rows = await this.dataSource
      .getRepository(TBLocationReview)
      .createQueryBuilder('r')
      .select('r.locationId', 'locationId')
      .addSelect('COUNT(*)', 'total')
      .where({ locationId: In(locationIds), isHidden: false })
      .groupBy('r.locationId')
      .getRawMany<{ locationId: number; total: string }>();
    return new Map(rows.map((r) => [Number(r.locationId), Number(r.total)]));
  }

  private filterByStatus(
    query: SelectQueryBuilder<TBLocation>,
    status?: LocationStatus,
  ): void {
    if (!status) return;
    query.andWhere('location.isLocked = :locked', {
      locked: status === 'locked',
    });
    if (status !== 'locked')
      query.andWhere('location.isActive = :active', {
        active: status === 'active',
      });
  }

  /** Numbers photos 1..n in the requested order; unnumbered ones go last. */
  private async saveMedia(
    locationId: number,
    media: CreateLocationMediaRequestDto[],
  ): Promise<void> {
    const order = (item: CreateLocationMediaRequestDto) =>
      item.displayOrder ?? MAX_INT;
    await this.locationMedia.save(
      [...media]
        .sort((a, b) => order(a) - order(b))
        .map(({ type, url }, index) =>
          this.locationMedia.create({
            type,
            url,
            displayOrder: index + 1,
            locationId,
          }),
        ),
    );
  }

  private async getLocationOwner(
    id: number,
  ): Promise<GetLocationOwnerResponseDto | null> {
    const ownerQuery = this.dataSource
      .getRepository('tb_user_default')
      .createQueryBuilder('user');
    const owner = await ownerQuery
      .leftJoin('tb_user_profile', 'profile', 'profile.id = user.userProfileId')
      .select([
        'user.id as id',
        'profile.fullName as fullName',
        'profile.avatarUrl as avatarUrl',
      ])
      .where('user.id = :ownerId', { ownerId: id })
      .getRawOne<GetLocationOwnerResponseDto>();

    if (!owner) return null;
    return {
      id: Number(owner.id),
      fullName: owner.fullName ?? null,
      avatarUrl: owner.avatarUrl ?? null,
    };
  }

  private baseQueryBuilder(
    filter: ManagedLocationsQueryDto,
    ownerId?: number,
    userId?: number,
  ) {
    const query = this.location
      .createQueryBuilder('location')
      .leftJoin('tb_location_type', 'type', 'type.id = location.locationTypeId')
      .leftJoin(
        'tb_location_address',
        'address',
        'address.id = location.locationAddressId',
      );
    if (ownerId !== undefined) {
      query.andWhere('location.ownerId = :ownerId', { ownerId });
      this.filterByStatus(query, filter.status);
    } else if (filter.isFavourite !== true) {
      query
        .andWhere('location.isActive = :isActive', { isActive: true })
        .andWhere('location.isLocked = :isLocked', { isLocked: false })
        .andWhere(OWNER_ACTIVE_SQL);
    }

    if (userId !== undefined) {
      query.leftJoin(
        'tb_location_favourite',
        'favourite',
        // Khớp cả locationId và userId ngay khi JOIN
        'favourite.locationId = location.id AND favourite.userId = :userId',
        { userId },
      );
    }

    if (filter.isFavourite === true) {
      if (userId !== undefined) {
        query.andWhere('favourite.locationId IS NOT NULL');
      } else {
        query.andWhere('1 = 0');
      }
    }

    if (filter.locationTypeId !== undefined) {
      query.andWhere('type.id = :locationTypeId', {
        locationTypeId: filter.locationTypeId,
      });
    }

    const serviceIds = filter.serviceIds
      ? Array.from(new Set(filter.serviceIds))
      : [];
    if (serviceIds.length > 0) {
      query.andWhere(
        `location.id IN (
          SELECT ls.locationId
          FROM tb_location_service ls
          INNER JOIN tb_service s ON s.id = ls.serviceId AND s.isActive = 1
          WHERE ls.serviceId IN (:...serviceIds)
            AND ls.isActive = 1
          GROUP BY ls.locationId
          HAVING COUNT(DISTINCT ls.serviceId) = :serviceIdsCount
        )`,
        {
          serviceIds,
          serviceIdsCount: serviceIds.length,
        },
      );
    }

    if (filter.guestCount !== undefined) {
      query.andWhere('location.maxGuestCount >= :guestCount', {
        guestCount: filter.guestCount,
      });
    }

    if (filter.minPrice !== undefined) {
      query.andWhere('location.price >= :minPrice', {
        minPrice: filter.minPrice,
      });
    }

    if (filter.maxPrice !== undefined) {
      query.andWhere('location.price <= :maxPrice', {
        maxPrice: filter.maxPrice,
      });
    }

    if (filter.minArea !== undefined) {
      query.andWhere('location.area >= :minArea', { minArea: filter.minArea });
    }

    if (filter.maxArea !== undefined) {
      query.andWhere('location.area <= :maxArea', { maxArea: filter.maxArea });
    }

    if (filter.keyword) {
      const cleanedKeyword = this.buildCleanedVietNameseString(filter.keyword);
      const rawKeyword = contains(filter.keyword);
      query.andWhere(
        new Brackets((qb) => {
          qb.where(`location.name LIKE :rawKeyword ${ANY_CASE}`, {
            rawKeyword,
          });
          // Empty for a keyword of symbols only, and would match every place.
          if (/[a-z0-9]/.test(cleanedKeyword))
            qb.orWhere(
              `address.normalFullAddress LIKE :cleanedKeyword ${ANY_CASE}`,
              { cleanedKeyword: `%${cleanedKeyword}%` },
            ).orWhere(
              `REPLACE(LOWER(location.name), 'đ', 'd') LIKE :cleanedKeyword ${ANY_CASE}`,
            );
        }),
      );
    }

    if (
      filter.lat !== undefined &&
      filter.lng !== undefined &&
      filter.radiusKm !== undefined
    ) {
      const earthRadiusKm = 6371;
      query.andWhere(
        `(
          ${earthRadiusKm} * acos(LEAST(1, GREATEST(-1,
            cos(radians(:lat)) * cos(radians(address.lat)) *
            cos(radians(address.lng) - radians(:lng)) +
            sin(radians(:lat)) * sin(radians(address.lat))
          )))
        ) <= :radiusKm`,
        {
          lat: filter.lat,
          lng: filter.lng,
          radiusKm: filter.radiusKm,
        },
      );
    }

    return query;
  }

  public async getLocations(
    filter: ManagedLocationsQueryDto,
    userId?: number,
    ownerId?: number,
  ): Promise<GetLocationsResponseDto> {
    const query = this.baseQueryBuilder(filter, ownerId, userId);
    const total = await query.getCount();

    if (total === 0)
      return this.buildEmptyLocationsResponse(filter.page, filter.limit);

    // Lay id cac phong
    const baseLocation = await query
      .select([
        'location.id as id',
        'location.name as name',
        'location.description as description',
        'location.price as price',
        'location.priceUnit as priceUnit',
        'location.area as area',
        'location.createdAt as createdAt',
        'location.maxGuestCount as maxGuestCount',
        'location.averageRating as averageRating',
        // Saved places of a blocked owner stay listed, but as closed.
        `(location.isActive AND ${OWNER_ACTIVE_SQL}) as isActive`,
        'location.isLocked as isLocked',
        'location.quantity as quantity',
        'location.hourlyPrice as hourlyPrice',
        'location.nightlyPrice as nightlyPrice',
        'location.minHours as minHours',
        'location.bufferMinutes as bufferMinutes',
        'type.id as typeId',
        'type.name as typeName',
        'type.code as typeCode',
        'type.typeUnit as typeUnit',
        'address.id as addressId',
        'address.fullAddress as fullAddress',
        'address.province as province',
        'address.district as district',
        'address.country as country',
        'address.lat as lat',
        'address.lng as lng',
        userId !== undefined
          ? 'IF(favourite.locationId IS NOT NULL, 1, 0) as isFavourite'
          : '0 as isFavourite',
      ])
      .orderBy(
        filter?.sortBy ? `location.${filter.sortBy}` : 'location.id',
        (filter?.sortOrder || 'DESC').toUpperCase() === 'ASC' ? 'ASC' : 'DESC',
      )
      // The same column twice would keep only the last direction.
      .addOrderBy(filter?.sortBy ? 'location.id' : 'location.createdAt', 'DESC')
      .offset((filter.page - 1) * filter.limit) // Phân trang
      .limit(filter.limit)
      .getRawMany<RawLocationRow>();

    const locationIds = baseLocation.map((item) => item.id);
    if (locationIds.length === 0) {
      return {
        data: [],
        meta: {
          page: filter.page,
          limit: filter.limit,
          total,
          totalPages: Math.ceil(total / filter.limit),
        },
      };
    }

    const [thumbnailMap, reviewCounts] = await Promise.all([
      this.getThumbnails(locationIds),
      this.getReviewCounts(locationIds),
    ]);

    return {
      data: baseLocation.map((location) => ({
        id: location.id,
        createdAt: location.createdAt,
        name: location.name,
        description: location.description,
        price: location.price,
        priceUnit: location.priceUnit,
        area: location.area,
        maxGuestCount: location.maxGuestCount,
        averageRating: location.averageRating,
        reviewCount: reviewCounts.get(location.id) ?? 0,
        quantity: Number(location.quantity),
        hourlyPrice:
          location.hourlyPrice == null ? null : Number(location.hourlyPrice),
        nightlyPrice:
          location.nightlyPrice == null ? null : Number(location.nightlyPrice),
        minHours: Number(location.minHours),
        bufferMinutes: Number(location.bufferMinutes),
        isFavourite: Boolean(Number(location.isFavourite)),
        isActive: Boolean(Number(location.isActive)),
        isLocked: Boolean(Number(location.isLocked)),
        address: {
          id: location.addressId,
          fullAddress: location.fullAddress,
          province: location.province,
          district: location.district,
          country: location.country,
          lat: location.lat,
          lng: location.lng,
        },
        type: {
          id: location.typeId,
          name: location.typeName,
          code: location.typeCode,
          typeUnit: location.typeUnit,
        },
        thumbnailMedia: thumbnailMap.get(location.id) || null,
      })),
      meta: {
        page: filter.page,
        limit: filter.limit,
        total: total,
        totalPages: Math.ceil(total / filter.limit),
      },
    };
  }

  public async getLocationDetail(
    id: number,
    userId?: number,
  ): Promise<GetLocationDetailResponseDto | null> {
    const baseLocation = await this.location.findOne({
      where: { id },
    });
    if (!baseLocation || !baseLocation.isActive || baseLocation.isLocked) {
      return null;
    }

    if (await isOwnerInactive(this.dataSource.manager, baseLocation.ownerId))
      return null;
    return this.buildDetail(baseLocation, userId);
  }

  /** For the owner and the admin: whatever the state, ready to be saved back. */
  public async getManagedLocationDetail(
    id: number,
  ): Promise<ManagedLocationDetailDto | null> {
    const location = await this.location.findOne({ where: { id } });
    if (!location) return null;
    const { isLocked, lockedAt, lockReason, locationAddressId } = location;
    const [detail, address, services, unlockRequest] = await Promise.all([
      this.buildDetail(location),
      this.locationAddress.findOne({ where: { id: locationAddressId } }),
      this.getManagedServices(id),
      isLocked
        ? this.dataSource.getRepository(TBLocationUnlockRequest).findOne({
            where: {
              locationId: id,
              // Requests of an earlier lock are over. Old locks have no time.
              ...(lockedAt && { createdAt: MoreThanOrEqual(lockedAt) }),
            },
            order: { id: 'DESC' },
          })
        : null,
    ]);
    return {
      ...detail,
      address: detail.address &&
        address && {
          ...detail.address,
          province: address.province,
          district: address.district,
          country: address.country,
        },
      // Old rows say IMAGE, which an update would refuse.
      media: detail.media.map((item) => ({
        ...item,
        type: item.type.toLowerCase(),
      })),
      services,
      lockReason: lockReason ?? null,
      lockedAt: lockedAt ?? null,
      unlockRequest: unlockRequest && toUnlockRequest(unlockRequest),
    };
  }

  /** An update removes the links it does not get, except to retired ones. */
  private async getManagedServices(
    locationId: number,
  ): Promise<ManagedLocationDetailDto['services']> {
    const links = await this.locationService
      .createQueryBuilder('ls')
      .innerJoin(TBService, 's', 's.id = ls.serviceId AND s.isActive = 1')
      .select([
        'ls.serviceId AS serviceId',
        's.name AS name',
        'ls.isFree AS isFree',
        'ls.price AS price',
        'ls.priceUnit AS priceUnit',
        'ls.isActive AS isActive',
      ])
      .where('ls.locationId = :locationId', { locationId })
      .orderBy('ls.isFree', 'DESC')
      .addOrderBy('ls.price', 'ASC')
      .addOrderBy('ls.serviceId', 'ASC')
      .getRawMany<ManagedLocationDetailDto['services'][number]>();
    return links.map(({ price, priceUnit, ...link }) => ({
      ...link,
      isFree: Boolean(link.isFree),
      price: price ?? undefined,
      priceUnit: priceUnit ?? undefined,
      isActive: Boolean(link.isActive),
    }));
  }

  private async buildDetail(
    baseLocation: TBLocation,
    userId?: number,
  ): Promise<GetLocationDetailResponseDto> {
    const { id } = baseLocation;

    const [isFavourite, owner, address, type, media, services, reviewCounts] =
      await Promise.all([
        userId !== undefined
          ? this.locationFavourite
              .findOne({ where: { locationId: id, userId } })
              .then((fav) => fav !== null)
          : Promise.resolve(false),
        baseLocation.ownerId
          ? this.getLocationOwner(baseLocation.ownerId)
          : Promise.resolve(null),
        baseLocation.locationAddressId
          ? this.getLocationAddress(baseLocation.locationAddressId)
          : Promise.resolve(null),
        baseLocation.locationTypeId
          ? this.getLocationType(baseLocation.locationTypeId)
          : Promise.resolve(null),
        this.getLocationMedia(baseLocation.id),
        this.getLocationServices(baseLocation.id),
        this.getReviewCounts([id]),
      ]);
    return {
      id: baseLocation.id,
      name: baseLocation.name,
      description: baseLocation.description,
      price: baseLocation.price,
      hourlyPrice:
        baseLocation.hourlyPrice != null
          ? Number(baseLocation.hourlyPrice)
          : null,
      nightlyPrice:
        baseLocation.nightlyPrice != null
          ? Number(baseLocation.nightlyPrice)
          : null,
      minHours: Number(baseLocation.minHours),
      bufferMinutes: Number(baseLocation.bufferMinutes),
      quantity: Number(baseLocation.quantity),
      priceUnit: baseLocation.priceUnit,
      area: baseLocation.area,
      maxGuestCount: baseLocation.maxGuestCount,
      averageRating: baseLocation.averageRating,
      reviewCount: reviewCounts.get(id) ?? 0,
      isFavourite: isFavourite,
      isActive: Boolean(baseLocation.isActive),
      isLocked: Boolean(baseLocation.isLocked),
      createdAt: baseLocation.createdAt,
      owner: owner || null,
      address: address || null,
      type: type || null,
      media: media || [],
      services: services || [],
    };
  }

  public async createLocation(
    payload: CreateLocationRepositoryDto,
  ): Promise<GetLocationDetailResponseDto> {
    // First, as removing the role locks the user before the places.
    await assertIsOwner(this.dataSource.manager, payload.ownerId, {
      lock: true,
    });
    await this.assertTypeIsOffered(payload.locationTypeId);
    await this.assertServicesAreOffered(
      (payload.services ?? []).map((s) => s.serviceId),
    );

    const address = await this.locationAddress.save(
      this.locationAddress.create({
        ...payload.address,
        normalFullAddress: this.buildCleanedVietNameseString(
          payload.address.fullAddress,
        ),
      }),
    );
    const location = await this.location.save(
      this.location.create({
        name: payload.name,
        description: payload.description ?? null,
        ownerId: payload.ownerId,
        price: payload.price,
        priceUnit: payload.priceUnit,
        hourlyPrice: payload.hourlyPrice ?? null,
        nightlyPrice: payload.nightlyPrice ?? null,
        minHours: payload.minHours ?? 1,
        bufferMinutes: payload.bufferMinutes ?? 0,
        area: payload.area,
        maxGuestCount: payload.maxGuestCount,
        quantity: payload.quantity,
        locationAddressId: address.id,
        locationTypeId: payload.locationTypeId,
        averageRating: 0,
      }),
    );

    if (payload.media?.length) await this.saveMedia(location.id, payload.media);

    if (payload.services && payload.services.length > 0) {
      await this.locationService.save(
        payload.services.map((service) =>
          this.locationService.create({
            locationId: location.id,
            serviceId: service.serviceId,
            price: service.isFree ? undefined : service.price,
            priceUnit: service.isFree ? undefined : service.priceUnit,
            isFree: service.isFree,
            isActive: service.isActive ?? true,
          }),
        ),
      );
    }

    return (await this.getLocationDetail(
      location.id,
    )) as GetLocationDetailResponseDto;
  }

  public async getAllLocationTypes(): Promise<GetLocationTypeResponseDto[]> {
    const locationTypes = await this.locationType.find();
    return locationTypes.map((type) => ({
      id: type.id,
      name: type.name,
      code: type.code,
      typeUnit: type.typeUnit,
      canHaveMultiRoom: Boolean(type.canHaveMultiRoom),
      isActive: Boolean(type.isActive),
    }));
  }

  public async findOwnerIdByLocationId(
    locationId: number,
  ): Promise<number | null> {
    const location = await this.location.findOne({
      select: { ownerId: true },
      where: { id: locationId },
    });

    return location?.ownerId ?? null;
  }

  public async countMediaByLocationId(locationId: number): Promise<number> {
    return await this.locationMedia.count({ where: { locationId } });
  }

  private buildCleanedVietNameseString(str: string): string {
    return str
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '') // Loại bỏ dấu tiếng Việt
      .replace(/đ/gi, 'd')
      .replaceAll('-', ' ') // Thay dấu gạch ngang bằng khoảng trắng
      .split(',')
      .map((part) => part.trim())
      .filter((part) => part.length > 0)
      .join(', ')
      .replace(/[^a-zA-Z0-9, ]/g, '') // Xóa bỏ mọi ký tự đặc biệt khác, chỉ giữ chữ cái, số, dấu phẩy và khoảng trắng
      .replace(/\s+/g, ' ') // Thay nhiều khoảng trắng liên tiếp bằng một khoảng trắng duy nhất
      .toLowerCase()
      .trim(); // Xóa khoảng trắng thừa ở 2 đầu
  }

  public async findRelatedLocations(
    locationId: number,
    userId?: number,
  ): Promise<GetLocationsResponseDto | null> {
    const sourceLocation = await this.location
      .createQueryBuilder('location')
      .innerJoin(
        'tb_location_address',
        'address',
        'address.id = location.locationAddressId',
      )
      .select([
        'location.locationTypeId AS locationTypeId',
        'address.province AS province',
        'address.district AS district',
      ])
      .where('location.id = :locationId', { locationId })
      .andWhere('location.isActive = :isActive', { isActive: true })
      .andWhere('location.isLocked = :isLocked', { isLocked: false })
      .andWhere(OWNER_ACTIVE_SQL)
      .getRawOne<{
        locationTypeId: number;
        province: string | null;
        district: string | null;
      }>();

    if (!sourceLocation) {
      return null;
    }

    const relatedLocations = await this.location
      .createQueryBuilder('location')
      .leftJoin('tb_user_default', 'user', 'user.id = location.ownerId')
      .leftJoin('tb_user_profile', 'profile', 'profile.id = user.userProfileId')
      .leftJoin(
        'tb_location_address',
        'address',
        'address.id = location.locationAddressId',
      )
      .leftJoin('tb_location_type', 'type', 'type.id = location.locationTypeId')
      .leftJoin(
        'tb_location_favourite',
        'favourite',
        'favourite.locationId = location.id AND favourite.userId = :userId',
        { userId },
      )
      .select([
        'location.id as id',
        'location.name as name',
        'location.description as description',
        'location.price as price',
        'location.priceUnit as priceUnit',
        'location.area as area',
        'location.createdAt as createdAt',
        'location.maxGuestCount as maxGuestCount',
        'location.averageRating as averageRating',
        'location.isActive as isActive',
        'location.isLocked as isLocked',
        'type.id as typeId',
        'type.name as typeName',
        'type.code as typeCode',
        'type.typeUnit as typeUnit',
        'address.id as addressId',
        'address.fullAddress as fullAddress',
        'address.lat as lat',
        'address.lng as lng',
        userId !== undefined
          ? 'IF(favourite.locationId IS NOT NULL, 1, 0) as isFavourite'
          : '0 as isFavourite',
      ])
      .where('location.id != :locationId', { locationId })
      .andWhere('location.isActive = :isActive', { isActive: true })
      .andWhere('location.isLocked = :isLocked', { isLocked: false })
      .andWhere(OWNER_ACTIVE_SQL)
      .andWhere('location.locationTypeId = :sourceLocationTypeId', {
        sourceLocationTypeId: sourceLocation.locationTypeId,
      })
      .andWhere(
        new Brackets((qb) => {
          qb.where('address.district = :sourceDistrict', {
            sourceDistrict: sourceLocation.district,
          }).orWhere('address.province = :sourceProvince', {
            sourceProvince: sourceLocation.province,
          });
        }),
      )
      .addOrderBy('location.averageRating', 'DESC')
      .addOrderBy('location.createdAt', 'DESC')
      .addOrderBy('location.id', 'ASC')
      .limit(3)
      .getRawMany<RawLocationRow>();

    const locationIds = relatedLocations.map((item) => item.id);
    if (locationIds.length === 0) {
      return this.buildEmptyLocationsResponse(1, 3);
    }

    const [thumbnailMap, reviewCounts] = await Promise.all([
      this.getThumbnails(locationIds),
      this.getReviewCounts(locationIds),
    ]);

    return {
      data: relatedLocations.map((location) => ({
        id: location.id,
        name: location.name,
        description: location.description,
        price: location.price,
        priceUnit: location.priceUnit,
        area: location.area,
        maxGuestCount: location.maxGuestCount,
        averageRating: location.averageRating,
        reviewCount: reviewCounts.get(location.id) ?? 0,
        isFavourite: Boolean(Number(location.isFavourite)),
        isActive: Boolean(Number(location.isActive)),
        isLocked: Boolean(Number(location.isLocked)),
        address: {
          id: location.addressId,
          fullAddress: location.fullAddress,
          lat: location.lat,
          lng: location.lng,
        },
        type: {
          id: location.typeId,
          name: location.typeName,
          code: location.typeCode,
          typeUnit: location.typeUnit,
        },
        thumbnailMedia: thumbnailMap.get(location.id) || null,
      })),
      meta: {
        page: 1,
        limit: 3,
        total: relatedLocations.length,
        totalPages: Math.ceil(relatedLocations.length / 3),
      },
    };
  }
  public async toggleFavouriteLocation(
    userId: number,
    locationId: number,
  ): Promise<{ isFavourite: boolean }> {
    const removed = await this.locationFavourite.delete({ locationId, userId });
    if (removed.affected) return { isFavourite: false };
    await this.locationFavourite
      .createQueryBuilder()
      .insert()
      .values({ locationId, userId })
      .orIgnore()
      .execute();
    return { isFavourite: true };
  }

  public async getAdminLocations(
    filter: ManagedLocationsQueryDto,
  ): Promise<AdminLocationListResponseDto> {
    const query = this.location
      .createQueryBuilder('location')
      .leftJoin('tb_location_type', 'type', 'type.id = location.locationTypeId')
      .leftJoin(
        'tb_location_address',
        'address',
        'address.id = location.locationAddressId',
      )
      .leftJoin(
        'tb_user_default',
        'ownerUser',
        'ownerUser.id = location.ownerId',
      )
      .leftJoin(
        'tb_user_profile',
        'ownerProfile',
        'ownerProfile.id = ownerUser.userProfileId',
      );
    this.filterByStatus(query, filter.status);

    if (filter.locationTypeId !== undefined) {
      query.andWhere('type.id = :locationTypeId', {
        locationTypeId: filter.locationTypeId,
      });
    }

    if (filter.guestCount !== undefined) {
      query.andWhere('location.maxGuestCount >= :guestCount', {
        guestCount: filter.guestCount,
      });
    }

    if (filter.minPrice !== undefined) {
      query.andWhere('location.price >= :minPrice', {
        minPrice: filter.minPrice,
      });
    }

    if (filter.maxPrice !== undefined) {
      query.andWhere('location.price <= :maxPrice', {
        maxPrice: filter.maxPrice,
      });
    }

    if (filter.minArea !== undefined) {
      query.andWhere('location.area >= :minArea', { minArea: filter.minArea });
    }

    if (filter.maxArea !== undefined) {
      query.andWhere('location.area <= :maxArea', { maxArea: filter.maxArea });
    }

    if (filter.keyword) {
      const cleanedKeyword = this.buildCleanedVietNameseString(filter.keyword);
      const rawKeyword = contains(filter.keyword);
      query.andWhere(
        new Brackets((qb) => {
          qb.where(`location.name LIKE :rawKeyword ${ANY_CASE}`, {
            rawKeyword,
          })
            .orWhere(`ownerUser.email LIKE :rawKeyword ${ANY_CASE}`)
            .orWhere(`ownerProfile.fullName LIKE :rawKeyword ${ANY_CASE}`)
            .orWhere('ownerProfile.phoneNumber LIKE :rawKeyword');
          if (/[a-z0-9]/.test(cleanedKeyword))
            qb.orWhere(
              `address.normalFullAddress LIKE :cleanedKeyword ${ANY_CASE}`,
              { cleanedKeyword: `%${cleanedKeyword}%` },
            );
        }),
      );
    }

    const total = await query.getCount();

    if (total === 0) {
      return {
        data: [],
        meta: {
          page: filter.page,
          limit: filter.limit,
          total: 0,
          totalPages: 0,
        },
      };
    }

    const rawLocations = await query
      .select([
        'location.id as id',
        'location.name as name',
        'location.description as description',
        'location.price as price',
        'location.priceUnit as priceUnit',
        'location.area as area',
        'location.createdAt as createdAt',
        'location.maxGuestCount as maxGuestCount',
        'location.averageRating as averageRating',
        'location.isActive as isActive',
        'location.isLocked as isLocked',
        'location.quantity as quantity',
        'location.hourlyPrice as hourlyPrice',
        'location.nightlyPrice as nightlyPrice',
        'location.minHours as minHours',
        'location.bufferMinutes as bufferMinutes',
        'type.id as typeId',
        'type.name as typeName',
        'type.code as typeCode',
        'type.typeUnit as typeUnit',
        'address.id as addressId',
        'address.fullAddress as fullAddress',
        'address.province as province',
        'address.district as district',
        'address.country as country',
        'address.lat as lat',
        'address.lng as lng',
        'ownerUser.id as ownerId',
        'ownerUser.email as ownerEmail',
        'ownerProfile.fullName as ownerFullName',
        'ownerProfile.phoneNumber as ownerPhoneNumber',
        'ownerProfile.avatarUrl as ownerAvatarUrl',
      ])
      .orderBy(
        filter?.sortBy ? `location.${filter.sortBy}` : 'location.id',
        (filter?.sortOrder || 'DESC').toUpperCase() === 'ASC' ? 'ASC' : 'DESC',
      )
      // The same column twice would keep only the last direction.
      .addOrderBy(filter?.sortBy ? 'location.id' : 'location.createdAt', 'DESC')
      .offset((filter.page - 1) * filter.limit)
      .limit(filter.limit)
      .getRawMany<RawAdminLocationRow>();

    const locationIds = rawLocations.map((item) => item.id);

    const [thumbnailMap, reviewCounts] = await Promise.all([
      this.getThumbnails(locationIds),
      this.getReviewCounts(locationIds),
    ]);

    return {
      data: rawLocations.map((location) => ({
        id: location.id,
        createdAt: location.createdAt,
        name: location.name,
        description: location.description,
        price: location.price,
        priceUnit: location.priceUnit,
        area: location.area,
        maxGuestCount: location.maxGuestCount,
        averageRating: location.averageRating,
        reviewCount: reviewCounts.get(location.id) ?? 0,
        quantity: Number(location.quantity),
        hourlyPrice:
          location.hourlyPrice == null ? null : Number(location.hourlyPrice),
        nightlyPrice:
          location.nightlyPrice == null ? null : Number(location.nightlyPrice),
        minHours: Number(location.minHours),
        bufferMinutes: Number(location.bufferMinutes),
        isFavourite: false,
        isActive: Boolean(Number(location.isActive)),
        isLocked: Boolean(Number(location.isLocked)),
        owner: location.ownerId
          ? {
              id: location.ownerId,
              fullName: location.ownerFullName || null,
              phoneNumber: location.ownerPhoneNumber || null,
              email: location.ownerEmail || '',
              avatarUrl: location.ownerAvatarUrl || null,
            }
          : null,
        address: {
          id: location.addressId,
          fullAddress: location.fullAddress,
          province: location.province,
          district: location.district,
          country: location.country,
          lat: location.lat,
          lng: location.lng,
        },
        type: {
          id: location.typeId,
          name: location.typeName,
          code: location.typeCode,
          typeUnit: location.typeUnit,
        },
        thumbnailMedia: thumbnailMap.get(location.id) || null,
      })),
      meta: {
        page: filter.page,
        limit: filter.limit,
        total: total,
        totalPages: Math.ceil(total / filter.limit),
      },
    };
  }

  public async updateOwnerLocation(
    locationId: number,
    ownerId: number,
    payload: UpdateLocationRequestDto,
  ): Promise<TBLocation> {
    // First query on purpose: createBooking takes the same lock.
    const location = await this.location.findOne({
      where: { id: locationId },
      lock: { mode: 'pessimistic_write' },
    });

    if (!location) {
      throw new NotFoundException('Khong tim thay dia diem');
    }

    if (location.ownerId !== ownerId) {
      throw new ForbiddenException('Ban khong co quyen chinh sua dia diem nay');
    }
    // Not locked: that would be the reverse order of removing the role.
    await assertIsOwner(this.dataSource.manager, ownerId);

    if (payload.isActive === true && location.isLocked) {
      throw new ForbiddenException(
        'Dia diem dang bi Admin khoa, khong the bat hoat dong',
      );
    }

    if (
      payload.locationTypeId !== undefined &&
      payload.locationTypeId !== location.locationTypeId
    )
      await this.assertTypeIsOffered(payload.locationTypeId);

    if (
      payload.quantity !== undefined &&
      payload.quantity < location.quantity
    ) {
      const minimum = await this.getMinimumQuantity(
        locationId,
        payload.bufferMinutes ?? Number(location.bufferMinutes ?? 0),
      );
      if (payload.quantity < minimum) {
        throw new ConflictException(
          `Không thể giảm số phòng xuống dưới ${minimum} vì đang có ${minimum} phòng được đặt cùng lúc`,
        );
      }
    }

    if (payload.address) await this.updateAddress(location, payload.address);

    const updatableFields: (keyof UpdateLocationRequestDto)[] = [
      'name',
      'description',
      'price',
      'priceUnit',
      'hourlyPrice',
      'nightlyPrice',
      'minHours',
      'bufferMinutes',
      'area',
      'quantity',
      'maxGuestCount',
      'locationTypeId',
      'isActive',
    ];

    for (const field of updatableFields) {
      if (payload[field] !== undefined) {
        (location as unknown as Record<string, unknown>)[field] =
          payload[field];
      }
    }

    const saved = await this.location.save(location);

    if (payload.services !== undefined) {
      const requestedIds = payload.services.map((s) => s.serviceId);
      await this.assertServicesAreOffered(requestedIds, locationId);
      // The owner cannot see disabled ones, so leaving them out is no removal.
      const disabled = await this.dataSource.getRepository(TBService).find({
        select: { id: true },
        where: { isActive: false, id: Not(In(requestedIds)) },
      });
      await this.locationService.delete({
        locationId,
        serviceId: Not(In(disabled.map((s) => s.id))),
      });
      if (payload.services.length > 0) {
        await this.locationService.save(
          payload.services.map((service) =>
            this.locationService.create({
              locationId,
              serviceId: service.serviceId,
              price: service.isFree ? undefined : service.price,
              priceUnit: service.isFree ? undefined : service.priceUnit,
              isFree: service.isFree,
              isActive: service.isActive ?? true,
            }),
          ),
        );
      }
    }

    if (payload.media !== undefined) {
      await this.locationMedia.delete({ locationId });
      await this.saveMedia(locationId, payload.media);
    }

    return saved;
  }

  /** Most rooms held at the same moment from now on, at least 1. */
  private async getMinimumQuantity(
    locationId: number,
    bufferMinutes: number,
  ): Promise<number> {
    const now = Date.now();
    const bookings = await this.dataSource
      .getRepository(TBBooking)
      .createQueryBuilder('b')
      .where({
        locationId,
        status: In([
          BookingStatus.CREATED,
          BookingStatus.PENDING_PAYMENT,
          BookingStatus.CONFIRMED,
          BookingStatus.CHECKED_IN,
        ]),
      })
      .andWhere(
        "COALESCE(b.endTime, TIMESTAMP(b.endDate, '05:00:00')) > :cut",
        {
          cut: addMinutes(new Date(now), -bufferMinutes),
        },
      )
      .getMany();
    const held = bookings.map((booking) => {
      const nightly = () =>
        resolveBookingWindow({
          startDate: booking.startDate,
          endDate: booking.endDate,
        });
      return {
        start: Math.max(
          now,
          (booking.startTime ?? nightly().startTime).getTime(),
        ),
        end: addMinutes(
          booking.endTime ?? nightly().endTime,
          bufferMinutes,
        ).getTime(),
        rooms: Number(booking.roomNumber),
      };
    });
    return Math.max(1, peakRooms(held));
  }

  private async updateAddress(
    location: TBLocation,
    next: UpdateLocationAddressRequestDto,
  ): Promise<void> {
    const current = await this.locationAddress.findOne({
      where: { id: location.locationAddressId },
    });
    const { province, district, country } = next;
    if (!province || !district || !country) {
      // Older CMS screens resend the address without these three fields.
      const unmoved =
        current?.fullAddress === next.fullAddress &&
        Math.abs(Number(current.lat) - next.lat) < 1e-7 &&
        Math.abs(Number(current.lng) - next.lng) < 1e-7;
      if (unmoved) return;
      throw new BadRequestException(
        'Vui lòng nhập đủ tỉnh/thành, quận/huyện và quốc gia khi đổi địa chỉ',
      );
    }
    // Never move another location that happens to share the address row.
    const shared = await this.location.exists({
      where: {
        id: Not(location.id),
        locationAddressId: location.locationAddressId,
      },
      withDeleted: true,
    });
    const saved = await this.locationAddress.save({
      ...(current && !shared ? { id: current.id } : {}),
      fullAddress: next.fullAddress,
      normalFullAddress: this.buildCleanedVietNameseString(next.fullAddress),
      province,
      district,
      country,
      lat: next.lat,
      lng: next.lng,
    });
    location.locationAddressId = saved.id;
  }
}
