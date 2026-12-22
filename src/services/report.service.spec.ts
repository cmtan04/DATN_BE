import { Repository } from 'typeorm';
import { TBBooking } from '@/entities/booking.entity';
import { TBLocation } from '@/entities/location/location.entity';
import { TBUserDefault } from '@/entities/user/user_default.entity';
import { TBRefundRequest } from '@/entities/refund_request.entity';
import { TBOwnerApplication } from '@/entities/user/owner_application.entity';
import { ReportService } from './report.service';

describe('ReportService', () => {
  it('neutralizes CSV formula injection and adds UTF-8 BOM', async () => {
    const bookingQb = {
      innerJoin: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      addSelect: jest.fn().mockReturnThis(),
      groupBy: jest.fn().mockReturnThis(),
      addGroupBy: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      getRawMany: jest.fn().mockResolvedValue([
        {
          locationId: 1,
          locationName: '=SUM(A1:A2)',
          bookingCount: 2,
          totalRevenue: 1500000,
        },
      ]),
    };

    const service = new ReportService(
      {
        createQueryBuilder: () => bookingQb,
      } as unknown as Repository<TBBooking>,
      {} as Repository<TBLocation>,
      {} as Repository<TBUserDefault>,
      {} as Repository<TBRefundRequest>,
      {} as Repository<TBOwnerApplication>,
    );

    const csv = await service.exportOwnerReportCsv(1, {});
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain(`"'=SUM(A1:A2)"`);
  });
});
