import { Body, Controller, Get, Post } from '@nestjs/common';
import { Public } from '@/common/decorators/public.decorator';
import { Role } from '@/common/decorators/role.decorator';
import { Audience } from '@/common/decorators/audience.decorator';
import { UserRole } from '@/assets/enum/user.enum';
import {
  CreateServiceRequestDto,
  ServiceResponseDto,
} from '@/dtos/service/service.dto';
import { ServiceService } from '@/services/service.service';

@Controller('services')
export class ServiceController {
  constructor(private readonly serviceService: ServiceService) {}

  @Get()
  @Public()
  public async getServices(): Promise<ServiceResponseDto[]> {
    return await this.serviceService.getServices();
  }

  @Post()
  @Role(UserRole.ADMIN)
  @Audience('cms')
  public async createService(
    @Body() payload: CreateServiceRequestDto,
  ): Promise<ServiceResponseDto> {
    return await this.serviceService.createService(payload);
  }
}
