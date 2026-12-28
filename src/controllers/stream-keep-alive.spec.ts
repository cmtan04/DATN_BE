import { EventEmitter2 } from '@nestjs/event-emitter';
import { NEVER, Observable } from 'rxjs';
import { BookingProcessController } from './bookingProcess.controller';
import { NotificationController } from './notification.controller';

jest.mock('nanoid', () => ({ customAlphabet: () => () => 'KEEPALIVE1' }));

describe('event streams', () => {
  const session = {
    userId: 1,
    jti: 'x',
    expiresAt: Date.now() + 3_600_000,
  };
  const auth = {
    verifyStreamToken: () => Promise.resolve(session),
    verifyNotificationSession: () => Promise.resolve(session),
    assertNotRevoked: () => Promise.resolve(),
    createRevocationSignal: () => NEVER,
  };
  const events = new EventEmitter2();
  const payments = new BookingProcessController(
    { getPaymentOwnerId: () => Promise.resolve(1) } as never,
    events,
    auth as never,
  );
  const notifications = new NotificationController(
    {} as never,
    events,
    auth as never,
  );

  // ngrok drops a connection after 5 minutes without data.
  it.each([
    ['payment', () => payments.streamPaymentStatus(1, 't'), 'payment.1'],
    [
      'notification',
      () => notifications.streamNotifications(1, 't'),
      'notification.1',
    ],
  ])('%s pings a silent client and stops at expiry', async (_, open, event) => {
    jest.useFakeTimers();
    try {
      const seen: unknown[] = [];
      let done = false;
      ((await open()) as Observable<unknown>).subscribe({
        next: (message) => seen.push(message),
        complete: () => (done = true),
      });
      await jest.advanceTimersByTimeAsync(4 * 60_000);
      expect(seen).toContainEqual({ type: 'ping', data: 'ping' });
      events.emit(event, { id: 9 });
      expect(seen.at(-1)).toEqual({ data: { id: 9 } });
      await jest.advanceTimersByTimeAsync(3_600_000);
      expect(done).toBe(true);
      expect(jest.getTimerCount()).toBe(0);
    } finally {
      jest.useRealTimers();
    }
  });
});
