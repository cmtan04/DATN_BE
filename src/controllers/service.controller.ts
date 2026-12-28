import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Public } from '@/common/decorators/public.decorator';
import { Role } from '@/common/decorators/role.decorator';
import { Audience } from '@/common/decorators/audience.decorator';
import { UserRole } from '@/assets/enum/user.enum';
import {
  CreateServiceRequestDto,
  ServiceResponseDto,
  UpdateServiceRequestDto,
} from '@/dtos/service/service.dto';
import { ServiceService } from '@/services/service.service';

@ApiTags('Services')
@Controller('services')
export class ServiceController {
  constructor(private readonly serviceService: ServiceService) {}

  @Get()
  @Public()
  @ApiOperation({ summary: 'List amenities, disabled ones included' })
  @ApiResponse({ status: 200, type: [ServiceResponseDto] })
  public async getServices(): Promise<ServiceResponseDto[]> {
    return await this.serviceService.getServices();
  }

  @Post()
  @Role(UserRole.ADMIN)
  @Audience('cms')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create an amenity' })
  @ApiResponse({ status: 201, type: ServiceResponseDto })
  @ApiResponse({ status: 409, description: 'Name already taken' })
  public async createService(
    @Body() payload: CreateServiceRequestDto,
  ): Promise<ServiceResponseDto> {
    return await this.serviceService.createService(payload);
  }

  @Patch(':id')
  @Role(UserRole.ADMIN)
  @Audience('cms')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Rename an amenity, change its icon or switch it' })
  @ApiResponse({ status: 200, type: ServiceResponseDto })
  @ApiResponse({ status: 404, description: 'Not found' })
  @ApiResponse({ status: 409, description: 'Name already taken' })
  public async updateService(
    @Param('id', ParseIntPipe) id: number,
    @Body() payload: UpdateServiceRequestDto,
  ): Promise<ServiceResponseDto> {
    return await this.serviceService.updateService(id, payload);
  }

  @Delete(':id')
  @Role(UserRole.ADMIN)
  @Audience('cms')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Delete an amenity that no location uses' })
  @ApiResponse({ status: 200, description: 'Deleted' })
  @ApiResponse({ status: 404, description: 'Not found' })
  @ApiResponse({ status: 409, description: 'Still used by a location' })
  public async deleteService(
    @Param('id', ParseIntPipe) id: number,
  ): Promise<{ deleted: true; id: number }> {
    return await this.serviceService.deleteService(id);
  }
}
