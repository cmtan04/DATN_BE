import { ForbiddenException } from '@nestjs/common';
import { EntityManager, Not } from 'typeorm';
import { UserRole, UserStatus } from '@/assets/enum/user.enum';
import { TBUserDefault } from '@/entities/user/user_default.entity';

/**
 * Whoever is blocked or no longer an owner cannot check guests in, so their
 * places take no bookings.
 */
export const isOwnerInactive = (
  manager: EntityManager,
  ownerId: number,
): Promise<boolean> =>
  manager.exists(TBUserDefault, {
    where: [
      { id: ownerId, status: Not(UserStatus.ACTIVE) },
      { id: ownerId, userRole: Not(UserRole.OWNER) },
    ],
  });

/**
 * The role may have been removed after the guard let the request in. Removing
 * it locks the user before the places, so pass `lock` only when the caller
 * holds no lock on a place yet.
 */
export const assertIsOwner = async (
  manager: EntityManager,
  userId: number,
  { lock = false } = {},
): Promise<void> => {
  const user = await manager.findOne(TBUserDefault, {
    where: { id: userId },
    ...(lock ? { lock: { mode: 'pessimistic_write' as const } } : {}),
  });
  if (Number(user?.userRole) !== Number(UserRole.OWNER))
    throw new ForbiddenException('Tài khoản không còn là Chủ cơ sở');
};

/** The same rule for queries that alias the place as `location`. */
export const OWNER_ACTIVE_SQL = `NOT EXISTS (
  SELECT 1 FROM tb_user_default inactive_owner
  WHERE inactive_owner.id = location.ownerId
    AND (inactive_owner.status <> ${UserStatus.ACTIVE}
      OR inactive_owner.userRole <> ${UserRole.OWNER})
)`;
