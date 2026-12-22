import { createHash } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APIError, PayOS } from '@payos/node';
import { PAYMENT_GATEWAY_TIMEOUT_MS } from '@/common/interfaces/payment-gateway.interface';
import {
  type IPayoutGateway,
  PayoutRejectedError,
  type PayoutRequest,
  type PayoutResult,
  type PayoutState,
  PayoutUnknownError,
} from '@/common/interfaces/payout-gateway.interface';

type SdkPayout = Awaited<ReturnType<PayOS['payouts']['get']>>;

const FAILED_STATES = new Set(['FAILED', 'CANCELLED', 'REVERSED', 'REJECTED']);

const toState = (state: string): PayoutState =>
  state === 'SUCCEEDED'
    ? 'SUCCEEDED'
    : FAILED_STATES.has(state)
      ? 'FAILED'
      : 'PENDING';

// PayOS documents these refusals only by text, some of them with HTTP 200.
// Extend it only with messages that prove nothing was sent.
const CLEAR_REFUSAL =
  /(duoi|thap hon|nho hon).*toi thieu|vuot.*han muc|khong du so du|so du.*khong du/;

const plain = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replaceAll('đ', 'd');

/** Real money. Uses its own keys, never those of the collection channel. */
@Injectable()
export class PayosPayoutService implements IPayoutGateway {
  private readonly logger = new Logger(PayosPayoutService.name);
  private readonly payos: PayOS | null = null;
  public readonly channel: string | null = null;

  constructor(config: ConfigService) {
    const read = (key: string) => config.get<string>(key)?.trim() ?? '';
    const clientId = read('PAYOS_PAYOUT_CLIENT_ID');
    const apiKey = read('PAYOS_PAYOUT_API_KEY');
    const checksumKey = read('PAYOS_PAYOUT_CHECKSUM_KEY');
    // The SDK falls back to the collection keys when one is undefined.
    if (!clientId || !apiKey || !checksumKey) return;
    this.payos = new PayOS({
      clientId,
      apiKey,
      checksumKey,
      timeout: PAYMENT_GATEWAY_TIMEOUT_MS,
      maxRetries: 0,
      logLevel: 'off', // debug level would log account numbers
    });
    this.channel = createHash('sha256')
      .update(clientId)
      .digest('hex')
      .slice(0, 12);
  }

  public async create(request: PayoutRequest): Promise<PayoutResult> {
    return this.call(async (payos) =>
      this.toResult(
        await payos.payouts.create(
          {
            referenceId: request.referenceId,
            amount: request.amount,
            description: request.description,
            toBin: request.bankBin,
            toAccountNumber: request.accountNumber,
          },
          request.idempotencyKey,
        ),
      ),
    );
  }

  public async findByReference(referenceId: string): Promise<PayoutResult[]> {
    return this.call(async (payos) => {
      const { data } = await payos.payouts.list({ referenceId });
      // Otherwise "not in this page" would look like "never sent".
      if (data.some((payout) => payout.referenceId !== referenceId))
        throw new Error('payOS ignored the reference filter');
      return data.map((payout) => this.toResult(payout));
    });
  }

  public async get(id: string): Promise<PayoutResult> {
    return this.call(async (payos) =>
      this.toResult(await payos.payouts.get(id)),
    );
  }

  public async getBalance() {
    return this.call(async (payos) => {
      const account = await payos.payoutsAccount.balance();
      const balance = Number(account.balance || NaN);
      if (!Number.isFinite(balance))
        throw new Error('payOS returned an unreadable balance');
      return { balance, accountNumber: account.accountNumber };
    });
  }

  private async call<T>(run: (payos: PayOS) => Promise<T>): Promise<T> {
    if (!this.payos) throw new PayoutUnknownError('Kênh chi chưa cấu hình');
    try {
      return await run(this.payos);
    } catch (error) {
      const api = error instanceof APIError ? error : null;
      const text = api?.desc || (error instanceof Error ? error.message : '');
      // Long digit runs can be account numbers.
      const message = text.replace(/\d{6,}/g, '****').slice(0, 300);
      this.logger.warn(
        `payOS payout error: status ${api?.status ?? '-'} code ${api?.code ?? '-'} ${message}`,
      );
      if (
        api?.status === 400 ||
        api?.status === 403 ||
        (api?.status === 200 && CLEAR_REFUSAL.test(plain(text)))
      )
        throw new PayoutRejectedError(message);
      throw new PayoutUnknownError(message, api?.status === 429);
    }
  }

  private toResult(payout: SdkPayout): PayoutResult {
    return {
      id: payout.id,
      referenceId: payout.referenceId,
      state: FAILED_STATES.has(payout.approvalState) ? 'FAILED' : 'PENDING',
      transactions: (payout.transactions ?? []).map((row) => ({
        state: toState(row.state),
        amount: Number(row.amount),
        bankBin: row.toBin,
        accountNumber: row.toAccountNumber,
        recipientName: row.toAccountName,
        bankReference: row.reference,
        errorMessage: row.errorMessage,
      })),
    };
  }
}
