import { EntityManager, Not } from 'typeorm';
import { UserStatus } from '@/assets/enum/user.enum';
import { TBUserDefault } from '@/entities/user/user_default.entity';

/** A blocked owner cannot check guests in, so their places take no bookings. */
export const isOwnerInactive = (
  manager: EntityManager,
  ownerId: number,
): Promise<boolean> =>
  manager.exists(TBUserDefault, {
    where: { id: ownerId, status: Not(UserStatus.ACTIVE) },
  });

/** The same rule for queries that alias the place as `location`. */
export const OWNER_ACTIVE_SQL = `NOT EXISTS (
  SELECT 1 FROM tb_user_default inactive_owner
  WHERE inactive_owner.id = location.ownerId
    AND inactive_owner.status <> ${UserStatus.ACTIVE}
)`;
