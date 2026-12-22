import { ANY_CASE } from '@/utils/search.util';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Repository } from 'typeorm';
import { Transactional } from 'typeorm-transactional';
import { TBUserDefault } from '@/entities/user/user_default.entity';
import { TBUserProfile } from '@/entities/user/user_profile.entity';
import { UserStatus } from '@/assets/enum/user.enum';
import { NotificationType } from '@/assets/enum/notification.enum';
import { NotificationWriter } from '@/services/notification-writer.service';
import {
  AdminUserListQueryDto,
  UpdateUserStatusRequestDto,
} from '@/dtos/admin/user.dto';

interface RawAdminUserRow {
  id: number;
  email: string;
  userRole: number;
  status: number;
  isEmailVerified: number | boolean;
  ownerRequestStatus: number;
  createdAt: Date;
  updatedAt: Date;
  fullName: string | null;
  phoneNumber: string | null;
  avatarUrl: string | null;
}

@Injectable()
export class AdminUserService {
  constructor(
    @InjectRepository(TBUserDefault)
    private readonly userRepo: Repository<TBUserDefault>,
    private readonly notifications: NotificationWriter,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  public async getUsers(query: AdminUserListQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;

    const qb = this.userRepo
      .createQueryBuilder('u')
      .leftJoin(
        TBUserProfile,
        'up',
        'up.id = u.userProfileId AND up.deletedAt IS NULL',
      )
      .where('u.deletedAt IS NULL');

    if (query.role !== undefined) {
      qb.andWhere('u.userRole = :role', { role: query.role });
    }
    if (query.status !== undefined) {
      qb.andWhere('u.status = :status', { status: query.status });
    }
    if (query.search?.trim()) {
      const kw = `%${query.search.trim()}%`;
      qb.andWhere(
        `(u.email LIKE :kw ${ANY_CASE} OR up.fullName LIKE :kw ${ANY_CASE} OR up.phoneNumber LIKE :kw)`,
        { kw },
      );
    }

    const total = await qb.getCount();

    const rows = await qb
      .clone()
      .select([
        'u.id AS id',
        'u.email AS email',
        'u.userRole AS userRole',
        'u.status AS status',
        'u.isEmailVerified AS isEmailVerified',
        'u.ownerRequestStatus AS ownerRequestStatus',
        'u.createdAt AS createdAt',
        'u.updatedAt AS updatedAt',
        'up.fullName AS fullName',
        'up.phoneNumber AS phoneNumber',
        'up.avatarUrl AS avatarUrl',
      ])
      .orderBy('u.createdAt', 'DESC')
      .offset((page - 1) * limit)
      .limit(limit)
      .getRawMany<RawAdminUserRow>();

    return {
      data: rows.map((r) => ({
        id: Number(r.id),
        email: r.email,
        userRole: Number(r.userRole),
        status: Number(r.status),
        isEmailVerified: Boolean(r.isEmailVerified),
        ownerRequestStatus: Number(r.ownerRequestStatus),
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
        profile: {
          fullName: r.fullName ?? null,
          phoneNumber: r.phoneNumber ?? null,
          avatarUrl: r.avatarUrl ?? null,
        },
      })),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      },
    };
  }

  @Transactional()
  public async updateUserStatus(
    adminId: number,
    targetUserId: number,
    payload: UpdateUserStatusRequestDto,
  ) {
    if (adminId === targetUserId) {
      throw new BadRequestException(
        'Khong the tu khoa hoac thay doi trang thai tai khoan cua chinh minh',
      );
    }

    const user = await this.userRepo.findOne({ where: { id: targetUserId } });
    if (!user) {
      throw new NotFoundException('User not found');
    }

    user.status = payload.status;
    const saved = await this.userRepo.save(user);

    const isBlocked = payload.status === UserStatus.BLOCKED;
    if (isBlocked) {
      this.eventEmitter.emit('session.revoked', { userId: targetUserId });
    }

    await this.notifications.stage(
      [
        {
          userId: targetUserId,
          type: NotificationType.GENERAL,
          eventKey: `user-status:${targetUserId}:${payload.status}:${Date.now()}`,
          title: isBlocked
            ? 'Tài khoản đã bị khóa'
            : 'Tài khoản đã được kích hoạt lại',
          message: payload.reason?.trim()
            ? payload.reason.trim()
            : isBlocked
              ? 'Tài khoản của bạn đã bị quản trị viên khóa.'
              : 'Tài khoản của bạn đã được mở khóa.',
        },
      ],
      targetUserId,
    );

    return {
      id: saved.id,
      email: saved.email,
      userRole: saved.userRole,
      status: saved.status,
      updatedAt: saved.updatedAt,
    };
  }
}
