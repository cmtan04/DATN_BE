import { Controller, Get, Header, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@/assets/enum/user.enum';
import { Role } from '@/common/decorators/role.decorator';
import { Audience } from '@/common/decorators/audience.decorator';
import { ReportQueryDto } from '@/dtos/report.dto';
import { ReportService } from '@/services/report.service';

@ApiTags('Admin Reports')
@ApiBearerAuth()
@Controller('admin')
@Role(UserRole.ADMIN)
@Audience('cms')
export class AdminReportController {
  constructor(private readonly reportService: ReportService) {}

  @Get('dashboard')
  public async getDashboard(@Query() query: ReportQueryDto) {
    return await this.reportService.getAdminDashboard(query);
  }

  @Get('reports/overview')
  public async getOverviewReport(@Query() query: ReportQueryDto) {
    return await this.reportService.getAdminOverviewReport(query);
  }

  @Get('reports/export')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header(
    'Content-Disposition',
    'attachment; filename="admin-revenue-report.csv"',
  )
  public async exportReport(@Query() query: ReportQueryDto) {
    return await this.reportService.exportAdminReportCsv(query);
  }
}
