/**
 * Read-only. Shows whether payOS finds a transfer by our reference:
 *   npx ts-node -r tsconfig-paths/register scripts/check-payout-lookup.ts <reference>
 */
import 'dotenv/config';
import { ConfigService } from '@nestjs/config';
import { PayosPayoutService } from '@/services/payos-payout.service';

async function main() {
  const reference = process.argv[2];
  if (!reference) throw new Error('Thiếu mã tham chiếu, ví dụ RF-1-1-abcdef12');
  const gateway = new PayosPayoutService(new ConfigService());
  if (!gateway.channel) throw new Error('Thiếu khóa PAYOS_PAYOUT_*');
  for (const value of [reference, `${reference.slice(0, 30)}-none`]) {
    const found = await gateway.findByReference(value);
    console.log(
      `${value}: ${found.length} lệnh`,
      found.map(({ id, state, transactions }) => ({
        id,
        state,
        transactions: transactions.map((row) => row.state),
      })),
    );
  }
}

main().catch((error: Error) => {
  console.error(error.message);
  process.exitCode = 1;
});
