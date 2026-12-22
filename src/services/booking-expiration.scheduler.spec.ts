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

it('does not start a second run while one is still waiting', async () => {
  let finish = () => {};
  const slow = {
    handleExpiredBookings: jest.fn(
      () => new Promise<void>((resolve) => (finish = resolve)),
    ),
    retryPaymentLinkClosures: jest.fn(),
  };
  const scheduler = new BookingExpirationScheduler(slow as never);
  const first = scheduler.handleExpiredBookings();
  await scheduler.handleExpiredBookings();
  expect(slow.handleExpiredBookings).toHaveBeenCalledTimes(1);
  finish();
  await first;
  const next = scheduler.handleExpiredBookings();
  expect(slow.handleExpiredBookings).toHaveBeenCalledTimes(2);
  finish();
  await next;
});
