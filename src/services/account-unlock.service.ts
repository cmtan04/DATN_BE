import { Injectable } from '@nestjs/common';
import { IsolationLevel, Transactional } from 'typeorm-transactional';
import { NotificationType } from '@/assets/enum/notification.enum';
import { UserStatus } from '@/assets/enum/user.enum';
import {
  AccountLockDto,
  AccountUnlockRequestsResponseDto,
} from '@/dtos/account-unlock.dto';
import {
  GetUnlockRequestsDto,
  toUnlockRequest,
  UnlockRequestDto,
} from '@/dtos/location-unlock.dto';
import { TBUserDefault } from '@/entities/user/user_default.entity';
import { AccountUnlockRepository } from '@/repositories/account-unlock.repository';
import { NotificationWriter } from '@/services/notification-writer.service';
import { TransactionEmailService } from '@/services/transaction-email.service';
import { appError } from '@common/errors/app-error';

@Injectable()
export class AccountUnlockService {
  constructor(
    private readonly requests: AccountUnlockRepository,
    private readonly notifications: NotificationWriter,
    private readonly emails: TransactionEmailService,
  ) {}

  /** What a blocked user may know once their password was checked. */
  public async describeLock(
    user: Pick<TBUserDefault, 'id' | 'lockReason' | 'lockedAt'>,
  ): Promise<AccountLockDto> {
    const request = await this.requests.findLatest(user.id, user.lockedAt);
    return {
      reason: user.lockReason ?? null,
      lockedAt: user.lockedAt ?? null,
      unlockRequest: request && toUnlockRequest(request),
    };
  }

  /** The caller has checked the password. */
  @Transactional({ isolationLevel: IsolationLevel.READ_COMMITTED })
  public async ask(userId: number, message: string): Promise<UnlockRequestDto> {
    const user = await this.requests.lockUser(userId);
    if (Number(user?.status) !== Number(UserStatus.BLOCKED))
      throw appError('UNLOCK_ACCOUNT_NOT_LOCKED');
    if (await this.requests.hasPending(userId))
      throw appError('UNLOCK_ALREADY_REQUESTED');
    const request = await this.requests.create(userId, message);
    const admins = await this.notifications.activeAdminIds();
    await this.notifications.stage(
      admins.map((adminId) => ({
        userId: adminId,
        type: NotificationType.ACCOUNT_UNLOCK_REQUESTED,
        audience: 'cms',
        // Location requests own `unlock-request:`; a repeated key is dropped.
        eventKey: `account-unlock-request:${request.id}:created`,
        title: 'Yêu cầu mở khóa tài khoản',
        message: `Tài khoản ${user?.email} xin được mở khóa.`,
      })),
    );
    return toUnlockRequest(request);
  }

  public async getRequests(
    query: GetUnlockRequestsDto,
  ): Promise<AccountUnlockRequestsResponseDto> {
    const [{ rows, meta }, pendingCount] = await Promise.all([
      this.requests.findForAdmin(query),
      this.requests.countPending(),
    ]);
    return {
      data: rows.map((row) => ({
        ...toUnlockRequest(row),
        user: {
          id: row.userId,
          fullName: row.fullName,
          email: row.email,
          phoneNumber: row.phoneNumber,
          userRole: row.userRole,
          status: row.userStatus,
          lockReason: row.lockReason,
          lockedAt: row.lockedAt,
        },
      })),
      meta,
      pendingCount,
    };
  }

  @Transactional({ isolationLevel: IsolationLevel.READ_COMMITTED })
  public async reject(
    id: number,
    adminId: number,
    reason: string,
  ): Promise<UnlockRequestDto> {
    const request = await this.requests.find(id);
    if (!request) throw appError('UNLOCK_NOT_FOUND');
    await this.requests.lockUser(request.userId);
    if (!(await this.requests.decide({ id }, adminId, reason)))
      throw appError('UNLOCK_ALREADY_DECIDED');
    this.emailResult(request.userId, reason);
    return toUnlockRequest((await this.requests.find(id)) ?? request);
  }

  /**
   * Closes what is waiting when an account stops being blocked: accepted
   * without a reject reason. The caller's transaction holds the user's lock.
   */
  public async close(
    userId: number,
    adminId: number,
    rejectReason: string | null,
  ): Promise<void> {
    if (await this.requests.decide({ userId }, adminId, rejectReason))
      this.emailResult(userId, rejectReason);
  }

  private emailResult(userId: number, rejectReason: string | null): void {
    this.emails.stage(
      rejectReason === null
        ? {
            userId,
            subject: 'Tài khoản đã được mở khóa',
            lines: [
              'Yêu cầu mở khóa tài khoản của bạn đã được chấp nhận.',
              'Bạn có thể đăng nhập lại.',
            ],
          }
        : {
            userId,
            subject: 'Yêu cầu mở khóa tài khoản bị từ chối',
            lines: [
              'Yêu cầu mở khóa tài khoản của bạn đã bị từ chối.',
              `Lý do: ${rejectReason}`,
            ],
          },
    );
  }
}
