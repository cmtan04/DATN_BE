import { Injectable } from '@nestjs/common';
import {
  CreateServiceRequestDto,
  ServiceResponseDto,
  UpdateServiceRequestDto,
} from '@/dtos/service/service.dto';
import { ServiceRepository } from '@/repositories/service.repository';

@Injectable()
export class ServiceService {
  constructor(private readonly serviceRepository: ServiceRepository) {}

  public async getServices(): Promise<ServiceResponseDto[]> {
    return await this.serviceRepository.findAll();
  }

  public async createService(
    payload: CreateServiceRequestDto,
  ): Promise<ServiceResponseDto> {
    return await this.serviceRepository.createService(payload);
  }

  public async updateService(
    id: number,
    payload: UpdateServiceRequestDto,
  ): Promise<ServiceResponseDto> {
    return await this.serviceRepository.updateService(id, payload);
  }

  public async deleteService(
    id: number,
  ): Promise<{ deleted: true; id: number }> {
    await this.serviceRepository.deleteService(id);
    return { deleted: true, id };
  }
}
