import {
  CreateServiceRequestDto,
  ServiceResponseDto,
  UpdateServiceRequestDto,
} from '@/dtos/service/service.dto';
import { TBLocationService } from '@/entities/location/location_service.entity';
import { TBService } from '@/entities/service.entity';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { IsolationLevel, Transactional } from 'typeorm-transactional';
import { lockFirstRow } from '@/utils/lock.util';
import { definedOnly } from '@/utils/object.util';

const toResponse = (service: TBService): ServiceResponseDto => ({
  id: service.id,
  name: service.name,
  icon: service.icon ?? null,
  isActive: Boolean(service.isActive),
});

const normalName = (name: string): string => name.trim().toLowerCase();

@Injectable()
export class ServiceRepository {
  constructor(
    @InjectRepository(TBService)
    private readonly serviceRepository: Repository<TBService>,
  ) {}

  /** Disabled ones too, marked as such, so the admin can turn them on again. */
  public async findAll(): Promise<ServiceResponseDto[]> {
    const services = await this.serviceRepository.find({
      order: { name: 'ASC', id: 'ASC' },
    });
    return services.map(toResponse);
  }

  @Transactional({ isolationLevel: IsolationLevel.READ_COMMITTED })
  public async createService(
    payload: CreateServiceRequestDto,
  ): Promise<ServiceResponseDto> {
    await lockFirstRow(this.serviceRepository);
    await this.assertNameIsFree(payload.name);
    return toResponse(
      await this.serviceRepository.save(
        this.serviceRepository.create({
          name: payload.name,
          icon: payload.icon ?? null,
          isActive: true,
        }),
      ),
    );
  }

  @Transactional({ isolationLevel: IsolationLevel.READ_COMMITTED })
  public async updateService(
    id: number,
    payload: UpdateServiceRequestDto,
  ): Promise<ServiceResponseDto> {
    const changes = definedOnly(payload);
    if (!Object.keys(changes).length)
      throw new BadRequestException('Không có thông tin nào để cập nhật');
    if (changes.name !== undefined) await lockFirstRow(this.serviceRepository);
    const service = await this.lockService(id);
    // Old data may hold a name twice; keeping one's own name is no rename.
    if (
      changes.name !== undefined &&
      normalName(changes.name) !== normalName(service.name)
    )
      await this.assertNameIsFree(changes.name, id);
    return toResponse(
      await this.serviceRepository.save(Object.assign(service, changes)),
    );
  }

  @Transactional({ isolationLevel: IsolationLevel.READ_COMMITTED })
  public async deleteService(id: number): Promise<void> {
    // Attaching an amenity locks its row too, so nobody adds a link meanwhile.
    await this.lockService(id);
    const used = await this.serviceRepository.manager.exists(
      TBLocationService,
      { where: { serviceId: id } },
    );
    if (used)
      throw new ConflictException(
        'Tiện ích đang được địa điểm sử dụng, không thể xóa. Bạn có thể tắt tiện ích này.',
      );
    await this.serviceRepository.delete(id);
  }

  private async lockService(id: number): Promise<TBService> {
    const service = await this.serviceRepository.findOne({
      where: { id },
      lock: { mode: 'pessimistic_write' },
    });
    if (!service) throw new NotFoundException('Không tìm thấy tiện ích');
    return service;
  }

  /** Case does not matter but accents do: "Gà" and "Ga" are different words. */
  private async assertNameIsFree(name: string, exceptId = 0): Promise<void> {
    const taken = await this.serviceRepository
      .createQueryBuilder('service')
      .where('LOWER(TRIM(service.name)) = :name COLLATE utf8mb4_bin', {
        name: normalName(name),
      })
      .andWhere('service.id <> :exceptId', { exceptId })
      .getExists();
    if (taken) throw new ConflictException('Tên tiện ích đã tồn tại');
  }
}
