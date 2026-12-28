import { EventEmitter2 } from '@nestjs/event-emitter';
import { DataSource, EntityManager } from 'typeorm';
import { runOnTransactionCommit } from 'typeorm-transactional';
import { NotificationType } from '@/assets/enum/notification.enum';
import { NotificationRepository } from '@/repositories/notification.repository';
import {
  NOTIFICATION_PUSH_REQUESTED,
  NotificationWriter,
} from './notification-writer.service';

jest.mock('typeorm-transactional', () => ({
  runOnTransactionCommit: jest.fn(),
}));

describe('NotificationWriter transaction boundary', () => {
  const manager = {
    findOne: jest.fn().mockResolvedValue({ ownerId: 9 }),
    find: jest.fn().mockResolvedValue([{ id: 8 }, { id: 10 }]),
  };
  const repo = { createMany: jest.fn() };
  const events = new EventEmitter2();
  const writer = new NotificationWriter(
    repo as unknown as NotificationRepository,
    { manager } as unknown as DataSource,
    events,
  );
  const event = {
    id: 1,
    userId: 2,
    title: 'Title',
    message: 'Body',
    isRead: false,
    type: NotificationType.BOOKING_CANCELLED,
    bookingCode: null,
    locationId: null,
    audience: 'client' as const,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    events.removeAllListeners();
  });

  it('persists only once per recipient and does not publish before commit', async () => {
    const recipient = {
      userId: 2,
      eventKey: 'booking:3:cancelled',
      type: event.type,
      title: event.title,
      message: event.message,
      audience: event.audience,
    };
    repo.createMany.mockResolvedValue([event]);
    const sse = jest.fn();
    const push = jest.fn();
    events.on('notification.2', sse);
    events.on(NOTIFICATION_PUSH_REQUESTED, push);

    expect(await writer.stage([recipient, recipient], 2)).toBe(true);
    expect(repo.createMany).toHaveBeenCalledWith(manager, [recipient]);
    expect(sse).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
    const [[afterCommit]] = jest.mocked(runOnTransactionCommit).mock.calls;
    afterCommit();
    await new Promise<void>((resolve) => setImmediate(resolve));
    expect(sse).toHaveBeenCalledWith(event);
    expect(push).toHaveBeenCalledWith(event);
  });

  it('does not enqueue delivery for a replay with no inserted notification', async () => {
    repo.createMany.mockResolvedValue([]);
    expect(await writer.stage([])).toBe(false);
    expect(runOnTransactionCommit).not.toHaveBeenCalled();
  });

  it('targets only the selected push recipient and isolates SSE listener failures', async () => {
    const owner = { ...event, id: 2, userId: 9 };
    const push = jest.fn();
    const ownerSse = jest.fn();
    events.on('notification.2', () => {
      throw new Error('listener failed');
    });
    events.on('notification.9', ownerSse);
    events.on(NOTIFICATION_PUSH_REQUESTED, push);
    writer.publish([event, owner], 2);
    await new Promise<void>((resolve) => setImmediate(resolve));
    expect(ownerSse).toHaveBeenCalledWith(owner);
    expect(push).toHaveBeenCalledTimes(1);
    expect(push).toHaveBeenCalledWith(event);
  });

  it('derives the booking recipient and the location owner from stored data', async () => {
    const items = await writer.bookingNotifications(
      NotificationType.BOOKING_CANCELLED,
      { id: 3, userId: 2, locationId: 4, bookingCode: 'ABC123' },
      manager as unknown as EntityManager,
      true,
    );
    expect(items).toEqual([
      expect.objectContaining({
        userId: 2,
        message: expect.stringContaining('hoàn tiền'),
        bookingCode: 'ABC123',
        audience: 'client',
      }),
      expect.objectContaining({
        userId: 9,
        audience: 'cms',
        message: 'Có thay đổi trong lịch đặt phòng của cơ sở.',
      }),
    ]);
    expect(items[1]).not.toHaveProperty('bookingCode');
  });
});
