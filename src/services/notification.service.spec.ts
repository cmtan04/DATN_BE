import { NotificationType } from '@/assets/enum/notification.enum';
import { NotificationRepository } from '@/repositories/notification.repository';
import { NotificationService } from './notification.service';

describe('NotificationService ownership and counters', () => {
  const date = new Date();
  const item = {
    id: 10,
    userId: 5,
    title: 'Title',
    message: 'Body',
    isRead: false,
    type: NotificationType.GENERAL,
    createdAt: date,
    updatedAt: date,
  };
  const repo = {
    findByUserId: jest.fn(),
    countUnread: jest.fn(),
    findById: jest.fn(),
    markRead: jest.fn(),
    mapResponse: jest.fn((value: typeof item) => value),
  };
  let service: NotificationService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new NotificationService(
      repo as unknown as NotificationRepository,
    );
  });

  it('derives the unread total from the same list, including an empty list', async () => {
    repo.findByUserId
      .mockResolvedValueOnce([item, { ...item, isRead: true }])
      .mockResolvedValueOnce([]);
    expect(await service.getCurrentUserNotifications(5, true)).toEqual({
      items: [item, { ...item, isRead: true }],
      unreadCount: 1,
    });
    expect(await service.getCurrentUserNotifications(5, true)).toEqual({
      items: [],
      unreadCount: 0,
    });
    expect(repo.findByUserId).toHaveBeenCalledTimes(2);
    expect(repo.countUnread).not.toHaveBeenCalled();
  });

  it('counts unread in the database when the page may not hold them all', async () => {
    repo.countUnread.mockResolvedValue(250);
    repo.findByUserId
      .mockResolvedValueOnce(Array.from({ length: 100 }, () => item))
      .mockResolvedValueOnce([item]);
    for (const page of [1, 2])
      expect(
        await service.getCurrentUserNotifications(5, true, page),
      ).toMatchObject({ unreadCount: 250 });
  });

  it('rejects missing and cross-account records without writing', async () => {
    repo.findById.mockResolvedValueOnce(null).mockResolvedValueOnce(item);
    await expect(
      service.markCurrentUserNotificationRead(5, 1),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      service.markCurrentUserNotificationRead(6, 10),
    ).rejects.toMatchObject({ status: 403 });
    expect(repo.markRead).not.toHaveBeenCalled();
  });

  it('marks once and returns the stored read state', async () => {
    const stored = { ...item, isRead: true };
    repo.findById.mockResolvedValueOnce(item).mockResolvedValue(stored);
    await expect(
      service.markCurrentUserNotificationRead(5, 10),
    ).resolves.toEqual(stored);
    await expect(
      service.markCurrentUserNotificationRead(5, 10),
    ).resolves.toEqual(stored);
    expect(repo.markRead).toHaveBeenCalledTimes(1);
    expect(repo.markRead).toHaveBeenCalledWith(10, 5);
  });
});
