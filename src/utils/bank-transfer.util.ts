import { createHmac, randomBytes } from 'node:crypto';
import { EntityManager, In } from 'typeorm';
import {
  BankTransferKind,
  BankTransferStatus,
  RefundStatus,
} from '@/assets/enum/payment.enum';
import { UserRole, UserStatus } from '@/assets/enum/user.enum';
import { TBBankTransfer } from '@/entities/bank_transfer.entity';
import { TBUserDefault } from '@/entities/user/user_default.entity';

/** Guests and owners only need to know the money is on its way, not how. */
export const guestRefundStatus = (status?: RefundStatus | null) =>
  status === RefundStatus.FAILED || status === RefundStatus.MANUAL
    ? RefundStatus.PROCESSING
    : (status ?? null);

export const ACCOUNT_NUMBER = /^[0-9A-Za-z]{6,19}$/;

export const maskAccount = (accountNumber: string): string =>
  '****' + accountNumber.slice(-4);

export const cleanAccount = (accountNumber: string): string =>
  accountNumber.replace(/\s/g, '');

export const lockKeyOf = (kind: BankTransferKind, sourceId: number): string =>
  `${kind}:${sourceId}`;

export interface TransferTarget {
  id: number;
  amount: number;
  bankBin: string | null;
  accountNumber: string;
  accountHolder: string;
}

// ponytail: per-process key. After a restart, or with several instances, the
// admin reloads the list; move the key to config if that ever happens often.
const fingerprintKey = randomBytes(32);

/** Proves that an approval covers exactly the amounts and accounts shown. */
export const fingerprintOf = (targets: TransferTarget[]): string =>
  createHmac('sha256', fingerprintKey)
    .update(
      JSON.stringify(
        [...targets]
          .sort((a, b) => a.id - b.id)
          .map((row) => [
            row.id,
            row.amount,
            row.bankBin,
            row.accountNumber,
            row.accountHolder,
          ]),
      ),
    )
    .digest('hex');

/** Latest attempt of each source. */
export async function latestTransfers(
  manager: EntityManager,
  kind: BankTransferKind,
  sourceIds: number[],
): Promise<Map<number, TBBankTransfer>> {
  if (!sourceIds.length) return new Map();
  const rows = await manager.find(TBBankTransfer, {
    where: { kind, sourceId: In(sourceIds) },
    order: { attempt: 'ASC' },
  });
  return new Map(rows.map((row) => [row.sourceId, row]));
}

/** True while running and after success: nobody may pay this source again. */
export const isAutomatic = (transfer?: TBBankTransfer): boolean =>
  transfer !== undefined && transfer.status !== BankTransferStatus.FAILED;

/** The holder, or anyone once the holder is no longer an active admin. */
export async function mayActFor(
  manager: EntityManager,
  holderId: number | null | undefined,
  adminId: number,
): Promise<boolean> {
  if (holderId === adminId) return true;
  const holderActive = await manager.exists(TBUserDefault, {
    where: {
      id: holderId ?? 0,
      userRole: UserRole.ADMIN,
      status: UserStatus.ACTIVE,
    },
  });
  return !holderActive;
}
