import { In, Not } from 'typeorm';
import { ReportService } from './report.service';

describe('ReportService', () => {
  it('neutralizes CSV formula injection but keeps negative numbers', async () => {
    const query = jest
      .fn()
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        {
          locationId: 1,
          locationName: '=SUM(A1:A2)',
          day: '2026-06-01',
          amount: '-1500',
          bookings: '1',
        },
      ])
      .mockResolvedValueOnce([]);
    const service = new ReportService(
      { query } as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );

    const csv = await service.exportAdminReportCsv({});
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain(`"'=SUM(A1:A2)"`);
    expect(csv).toContain(`"-1500"`);
  });

  it('subtracts only refunds that were really sent, but keeps the rest visible', async () => {
    const query = jest.fn().mockResolvedValue([]);
    const count = jest.fn().mockResolvedValue(0);
    const manager = { count: jest.fn().mockResolvedValue(0) };
    const createQueryBuilder = () => {
      // Every step returns the builder; there are no rows.
      const builder: unknown = new Proxy(
        {},
        {
          get: (_, step) =>
            step === 'getRawMany'
              ? () => Promise.resolve([])
              : step === 'getRawOne'
                ? () => Promise.resolve(undefined)
                : () => builder,
        },
      );
      return builder;
    };
    const bookings = { query, manager, createQueryBuilder };
    const repo = {
      count,
      createQueryBuilder,
      find: () => Promise.resolve([]),
    };
    const service = new ReportService(
      bookings as never,
      repo as never,
      repo as never,
      repo as never,
      repo as never,
    );
    await service.getAdminDashboard({});

    const refundSql = (query.mock.calls as [string][])
      .map(([sql]) => sql)
      .filter((sql) => sql.includes('tb_refund_request'));
    expect(refundSql).toHaveLength(1);
    expect(refundSql[0]).toContain("r.status = 'COMPLETED'");
    expect(count).toHaveBeenCalledWith({
      where: { status: Not(In(['COMPLETED', 'REJECTED', 'CANCELLED'])) },
    });
    expect(manager.count).toHaveBeenCalledWith(expect.anything(), {
      where: { status: Not('PAID') },
    });
  });
});
