import { getRepositoryToken } from '@nestjs/typeorm';
import { Test } from '@nestjs/testing';
import { IsNull } from 'typeorm';
import { NotificationType } from '@/assets/enum/notification.enum';
import { TBNotification } from '@/entities/notifications.entity';
import { TBUserDeviceToken } from '@/entities/user_device_token.entity';
import { NotificationRepository } from './notification.repository';

describe('NotificationRepository', () => {
  const find = jest.fn();
  const update = jest.fn();
  const count = jest.fn();
  let repository: NotificationRepository;
  const now = new Date();
  const item = {
    id: 3,
    userId: 2,
    title: 'Old',
    message: 'Message',
    isRead: false,
    createdAt: now,
    updatedAt: now,
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module = await Test.createTestingModule({
      providers: [
        NotificationRepository,
        {
          provide: getRepositoryToken(TBNotification),
          useValue: { find, update, count },
        },
        { provide: getRepositoryToken(TBUserDeviceToken), useValue: {} },
      ],
    }).compile();
    repository = module.get(NotificationRepository);
  });

  it('reads only active items for the user with a stable tie break and maps old data', async () => {
    find.mockResolvedValue([item]);
    expect(await repository.findByUserId(2, 'client')).toEqual([
      {
        ...item,
        type: NotificationType.GENERAL,
        bookingCode: null,
        locationId: null,
        audience: null,
      },
    ]);
    expect(find).toHaveBeenCalledWith({
      where: [
        { userId: 2, audience: 'client' },
        { userId: 2, audience: IsNull() },
      ],
      order: { createdAt: 'DESC', id: 'DESC' },
      skip: 0,
      take: 100,
    });
  });

  it('counts unread for one side and the shared ones', async () => {
    count.mockResolvedValue(3);
    expect(await repository.countUnread(2, 'cms')).toBe(3);
    expect(count).toHaveBeenCalledWith({
      where: [
        { userId: 2, isRead: false, audience: 'cms' },
        { userId: 2, isRead: false, audience: IsNull() },
      ],
    });
  });

  it('returns where the notification leads', async () => {
    const target = {
      bookingCode: 'ABC123',
      locationId: 4,
      audience: 'cms',
    };
    find.mockResolvedValue([{ ...item, ...target }]);
    expect((await repository.findByUserId(2, 'cms'))[0]).toMatchObject(target);
  });

  it('scopes mark-read to unread, active rows of the same account', async () => {
    update.mockResolvedValue({ affected: 1 });
    await repository.markRead(3, 2);
    const criteria = update.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(criteria).toMatchObject({ id: 3, userId: 2, isRead: false });
    expect(criteria.deletedAt).toBeDefined();
    expect(update).toHaveBeenCalledWith(criteria, { isRead: true });
  });

  it('marks every unread, active row of one side and the shared ones at once', async () => {
    update.mockResolvedValue({ affected: 12 });
    expect(await repository.markAllRead(2, 'cms')).toBe(12);
    const own = { userId: 2, isRead: false, deletedAt: IsNull() };
    expect(update.mock.calls).toEqual([
      [
        [
          { ...own, audience: 'cms' },
          { ...own, audience: IsNull() },
        ],
        { isRead: true },
      ],
    ]);
  });
});
