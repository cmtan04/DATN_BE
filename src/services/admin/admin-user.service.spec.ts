import { BadRequestException, NotFoundException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Repository } from 'typeorm';
import { TBUserDefault } from '@/entities/user/user_default.entity';
import { UserStatus } from '@/assets/enum/user.enum';
import { NotificationWriter } from '@/services/notification-writer.service';
import { AdminUserService } from './admin-user.service';

jest.mock('typeorm-transactional', () => ({
  Transactional: () => () => undefined,
  runOnTransactionCommit: (run: () => void) => run(),
}));

describe('AdminUserService', () => {
  it('blocks admin from locking own account', async () => {
    const service = new AdminUserService(
      {} as Repository<TBUserDefault>,
      { stage: jest.fn() } as unknown as NotificationWriter,
      { emit: jest.fn() } as unknown as EventEmitter2,
    );
    await expect(
      service.updateUserStatus(1, 1, { status: UserStatus.BLOCKED }),
    ).rejects.toThrow(BadRequestException);
  });

  it('throws NotFoundException when target user does not exist', async () => {
    const service = new AdminUserService(
      {
        findOne: jest.fn().mockResolvedValue(null),
      } as unknown as Repository<TBUserDefault>,
      { stage: jest.fn() } as unknown as NotificationWriter,
      { emit: jest.fn() } as unknown as EventEmitter2,
    );
    await expect(
      service.updateUserStatus(1, 999, { status: UserStatus.BLOCKED }),
    ).rejects.toThrow(NotFoundException);
  });

  it('ends the sessions of a deactivated user and says so', async () => {
    const user = { id: 2, status: UserStatus.ACTIVE, tokenVersion: 3 };
    const emit = jest.fn();
    const stage = jest.fn();
    const service = new AdminUserService(
      {
        findOne: () => Promise.resolve(user),
        save: (u: unknown) => Promise.resolve(u),
      } as unknown as Repository<TBUserDefault>,
      { stage } as unknown as NotificationWriter,
      { emit } as unknown as EventEmitter2,
    );
    await service.updateUserStatus(1, 2, { status: UserStatus.INACTIVE });
    expect(user.tokenVersion).toBe(4);
    expect(emit).toHaveBeenCalledWith('session.revoked', { userId: 2 });
    expect(JSON.stringify(stage.mock.calls)).toContain('đã bị ngừng hoạt động');
    expect(JSON.stringify(stage.mock.calls)).not.toContain('kích hoạt lại');
  });

  it('blocks user, emits session.revoked, and stages notification', async () => {
    const user = {
      id: 2,
      email: 'u@test.local',
      status: UserStatus.ACTIVE,
    } as TBUserDefault;
    const emit = jest.fn();
    const stage = jest.fn().mockResolvedValue(undefined);
    const service = new AdminUserService(
      {
        findOne: jest.fn().mockResolvedValue(user),
        save: jest.fn((u) => Promise.resolve(u)),
      } as unknown as Repository<TBUserDefault>,
      { stage } as unknown as NotificationWriter,
      { emit } as unknown as EventEmitter2,
    );

    const res = await service.updateUserStatus(1, 2, {
      status: UserStatus.BLOCKED,
      reason: 'Policy violation',
    });
    expect(res.status).toBe(UserStatus.BLOCKED);
    expect(user.tokenVersion).toBe(1);
    expect(emit).toHaveBeenCalledWith('session.revoked', { userId: 2 });
    expect(stage).toHaveBeenCalledTimes(1);
  });
});
