import { Controller, Get, Header, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@/assets/enum/user.enum';
import { Role } from '@/common/decorators/role.decorator';
import { Audience } from '@/common/decorators/audience.decorator';
import { User } from '@/common/decorators/user.decorator';
import { ReportQueryDto } from '@/dtos/report.dto';
import { ReportService } from '@/services/report.service';

@ApiTags('Owner Reports')
@ApiBearerAuth()
@Controller('owner')
@Role(UserRole.OWNER)
@Audience('cms')
export class OwnerReportController {
  constructor(private readonly reportService: ReportService) {}

  @Get('dashboard')
  public async getDashboard(
    @User('id') ownerId: number,
    @Query() query: ReportQueryDto,
  ) {
    return await this.reportService.getOwnerDashboard(ownerId, query);
  }

  @Get('reports/revenue')
  public async getRevenueReport(
    @User('id') ownerId: number,
    @Query() query: ReportQueryDto,
  ) {
    return await this.reportService.getOwnerRevenueReport(ownerId, query);
  }

  @Get('reports/export')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header(
    'Content-Disposition',
    'attachment; filename="owner-revenue-report.csv"',
  )
  public async exportReport(
    @User('id') ownerId: number,
    @Query() query: ReportQueryDto,
  ) {
    return await this.reportService.exportOwnerReportCsv(ownerId, query);
  }
}
