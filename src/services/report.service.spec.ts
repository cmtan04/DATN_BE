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
});
