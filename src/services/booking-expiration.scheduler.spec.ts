import { BookingExpirationScheduler } from './booking-expiration.scheduler';
import { BookingProcessService } from './bookingProcess.service';

jest.mock('@/utils/nanoID.util', () => ({ generateCode: () => 'TEST' }));

it('delegates each scheduler tick to expiration processing', async () => {
  const handleExpiredBookings = jest.fn().mockResolvedValue(undefined);
  const scheduler = new BookingExpirationScheduler({
    handleExpiredBookings,
    retryPaymentLinkClosures: jest.fn(),
  } as unknown as BookingProcessService);
  await scheduler.handleExpiredBookings();
  expect(handleExpiredBookings).toHaveBeenCalledTimes(1);
});
