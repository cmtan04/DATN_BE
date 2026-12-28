import { BookingExpirationScheduler } from './booking-expiration.scheduler';
import { BookingProcessService } from './bookingProcess.service';

jest.mock('@/utils/nanoID.util', () => ({ generateCode: () => 'TEST' }));

it('delegates each scheduler tick to expiration processing', async () => {
  const handleExpiredBookings = jest.fn().mockResolvedValue(undefined);
  const scheduler = new BookingExpirationScheduler(
    {
      handleExpiredBookings,
      retryPaymentLinkClosures: jest.fn(),
    } as unknown as BookingProcessService,
    {} as never,
  );
  await scheduler.handleExpiredBookings();
  expect(handleExpiredBookings).toHaveBeenCalledTimes(1);
});

it('never closes payment links twice at once', async () => {
  let finish = () => {};
  const retryPaymentLinkClosures = jest.fn(
    () => new Promise<void>((resolve) => (finish = resolve)),
  );
  const handleExpiredBookings = jest.fn().mockResolvedValue(undefined);
  const scheduler = new BookingExpirationScheduler(
    { handleExpiredBookings, retryPaymentLinkClosures } as never,
    {} as never,
  );
  const first = scheduler.handleExpiredBookings();
  await new Promise((resolve) => setImmediate(resolve));
  await scheduler.handleExpiredBookings();
  // Slow payOS calls do not hold up the expiry itself.
  expect(handleExpiredBookings).toHaveBeenCalledTimes(2);
  expect(retryPaymentLinkClosures).toHaveBeenCalledTimes(1);
  finish();
  await first;
});

it('closes due bookings on its own timer, one run at a time', async () => {
  let finish = () => {};
  const closeDueBookings = jest.fn(
    () => new Promise<void>((resolve) => (finish = resolve)),
  );
  const scheduler = new BookingExpirationScheduler(
    {} as never,
    { closeDueBookings } as never,
  );
  const first = scheduler.closeDueBookings();
  await scheduler.closeDueBookings();
  expect(closeDueBookings).toHaveBeenCalledTimes(1);
  finish();
  await first;
  void scheduler.closeDueBookings();
  expect(closeDueBookings).toHaveBeenCalledTimes(2);
});

it('does not start a second run while one is still waiting', async () => {
  let finish = () => {};
  const slow = {
    handleExpiredBookings: jest.fn(
      () => new Promise<void>((resolve) => (finish = resolve)),
    ),
    retryPaymentLinkClosures: jest.fn(),
  };
  const scheduler = new BookingExpirationScheduler(slow as never, {} as never);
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
