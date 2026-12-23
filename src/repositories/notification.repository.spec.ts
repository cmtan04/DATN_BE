import { getRepositoryToken } from '@nestjs/typeorm';
import { Test } from '@nestjs/testing';
import { NotificationType } from '@/assets/enum/notification.enum';
import { TBNotification } from '@/entities/notifications.entity';
import { TBUserDeviceToken } from '@/entities/user_device_token.entity';
import { NotificationRepository } from './notification.repository';

describe('NotificationRepository', () => {
  const find = jest.fn();
  const update = jest.fn();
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
          useValue: { find, update },
        },
        { provide: getRepositoryToken(TBUserDeviceToken), useValue: {} },
      ],
    }).compile();
    repository = module.get(NotificationRepository);
  });

  it('reads only active items for the user with a stable tie break and maps old data', async () => {
    find.mockResolvedValue([item]);
    expect(await repository.findByUserId(2)).toEqual([
      {
        ...item,
        type: NotificationType.GENERAL,
        bookingCode: null,
        locationId: null,
      },
    ]);
    expect(find).toHaveBeenCalledWith({
      where: { userId: 2 },
      order: { createdAt: 'DESC', id: 'DESC' },
      skip: 0,
      take: 100,
    });
  });

  it('returns where the notification leads', async () => {
    const target = { bookingCode: 'ABC123', locationId: 4 };
    find.mockResolvedValue([{ ...item, ...target }]);
    expect((await repository.findByUserId(2))[0]).toMatchObject(target);
  });

  it('scopes mark-read to unread, active rows of the same account', async () => {
    update.mockResolvedValue({ affected: 1 });
    await repository.markRead(3, 2);
    const criteria = update.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(criteria).toMatchObject({ id: 3, userId: 2, isRead: false });
    expect(criteria.deletedAt).toBeDefined();
    expect(update).toHaveBeenCalledWith(criteria, { isRead: true });
  });
});
