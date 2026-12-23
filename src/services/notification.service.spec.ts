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
    audience: 'client' as 'client' | null,
    createdAt: date,
    updatedAt: date,
  };
  const repo = {
    findByUserId: jest.fn(),
    countUnread: jest.fn(),
    findById: jest.fn(),
    markRead: jest.fn(),
    markAllRead: jest.fn(),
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
    expect(
      await service.getCurrentUserNotifications(5, 'client', true),
    ).toEqual({
      items: [item, { ...item, isRead: true }],
      unreadCount: 1,
    });
    expect(
      await service.getCurrentUserNotifications(5, 'client', true),
    ).toEqual({
      items: [],
      unreadCount: 0,
    });
    expect(repo.findByUserId).toHaveBeenCalledTimes(2);
    expect(repo.findByUserId).toHaveBeenCalledWith(5, 'client', 1);
    expect(repo.countUnread).not.toHaveBeenCalled();
  });

  it('counts unread in the database when the page may not hold them all', async () => {
    repo.countUnread.mockResolvedValue(250);
    repo.findByUserId
      .mockResolvedValueOnce(Array.from({ length: 100 }, () => item))
      .mockResolvedValueOnce([item]);
    for (const page of [1, 2])
      expect(
        await service.getCurrentUserNotifications(5, 'client', true, page),
      ).toMatchObject({ unreadCount: 250 });
    expect(repo.countUnread).toHaveBeenCalledWith(5, 'client');
  });

  it('rejects missing and cross-account records without writing', async () => {
    repo.findById.mockResolvedValueOnce(null).mockResolvedValueOnce(item);
    await expect(
      service.markCurrentUserNotificationRead(5, 1, 'client'),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      service.markCurrentUserNotificationRead(6, 10, 'client'),
    ).rejects.toMatchObject({ status: 403 });
    expect(repo.markRead).not.toHaveBeenCalled();
  });

  it('hides the notifications of the other side, but not the shared ones', async () => {
    repo.findById.mockResolvedValue(item);
    await expect(
      service.markCurrentUserNotificationRead(5, 10, 'cms'),
    ).rejects.toMatchObject({ status: 404 });
    expect(repo.markRead).not.toHaveBeenCalled();
    repo.findById.mockResolvedValue({ ...item, audience: null });
    await service.markCurrentUserNotificationRead(5, 10, 'cms');
    expect(repo.markRead).toHaveBeenCalledTimes(1);
  });

  it('reports how many it marked, also when nothing was unread', async () => {
    repo.markAllRead.mockResolvedValueOnce(12).mockResolvedValueOnce(0);
    for (const updated of [12, 0])
      expect(
        await service.markAllCurrentUserNotificationsRead(5, 'client'),
      ).toEqual({ updated });
    expect(repo.markAllRead).toHaveBeenCalledWith(5, 'client');
  });

  it('marks once and returns the stored read state', async () => {
    const stored = { ...item, isRead: true };
    repo.findById.mockResolvedValueOnce(item).mockResolvedValue(stored);
    await expect(
      service.markCurrentUserNotificationRead(5, 10, 'client'),
    ).resolves.toEqual(stored);
    await expect(
      service.markCurrentUserNotificationRead(5, 10, 'client'),
    ).resolves.toEqual(stored);
    expect(repo.markRead).toHaveBeenCalledTimes(1);
    expect(repo.markRead).toHaveBeenCalledWith(10, 5);
  });
});
