jest.mock('typeorm-transactional', () => ({
  IsolationLevel: { READ_COMMITTED: 'READ COMMITTED' },
  Transactional: () => () => undefined,
  runOnTransactionCommit: jest.fn(),
}));

import { ConflictException, ServiceUnavailableException } from '@nestjs/common';
import { DataSource, FindOperator } from 'typeorm';
import {
  BankTransferKind,
  BankTransferStatus,
} from '@/assets/enum/payment.enum';
import {
  PayoutRejectedError,
  type PayoutRequest,
  type PayoutResult,
  type PayoutState,
  PayoutUnknownError,
} from '@/common/interfaces/payout-gateway.interface';
import type { ResolveTransferDto } from '@/dtos/transfer.dto';
import { TBBankTransfer } from '@/entities/bank_transfer.entity';
import {
  BankTransferService,
  MAX_SENDS,
  OVERDUE_MS,
  RESEND_AFTER_MS,
} from './bank-transfer.service';

const { QUEUED, SENDING, SENT, SUCCEEDED, FAILED } = BankTransferStatus;
type Row = TBBankTransfer;

const matches = (value: unknown, wanted: unknown): boolean => {
  if (!(wanted instanceof FindOperator)) return value === wanted;
  if (wanted.type === 'in') return (wanted.value as unknown[]).includes(value);
  if (wanted.type === 'isNull') return value === null;
  if (wanted.type === 'not')
    return !matches(value, wanted.child ?? wanted.value);
  if (wanted.type === 'lessThan')
    return value !== null && (value as Date) < (wanted.value as Date);
  if (wanted.type === 'moreThan')
    return (value as number) > (wanted.value as number);
  throw new Error('unsupported operator ' + wanted.type);
};

/** Enough of an EntityManager to run the real rules on one table. */
class FakeManager {
  public rows: Row[] = [];
  private select(where: object | object[]) {
    const options = Array.isArray(where) ? where : [where];
    return this.rows.filter((row) =>
      options.some((option) =>
        Object.entries(option as Record<string, unknown>).every(
          ([key, wanted]) => matches(row[key as keyof Row], wanted),
        ),
      ),
    );
  }
  public find = (_: unknown, { where }: { where: object }) =>
    Promise.resolve(this.select(where).map((row) => ({ ...row })));
  public findOne = async (_: unknown, options: { where: object }) =>
    (await this.find(_, options))[0] ?? null;
  public findOneOrFail = this.findOne;
  public exists = () => Promise.resolve(false);
  public update = (_: unknown, where: object, changes: object) => {
    const found = this.select(where);
    found.forEach((row) => Object.assign(row, changes));
    return Promise.resolve({ affected: found.length });
  };
  public save = (saved: Row) => {
    Object.assign(this.rows.find(({ id }) => id === saved.id)!, saved);
    return Promise.resolve(saved);
  };
}

describe('BankTransferService', () => {
  const manager = new FakeManager();
  const gateway = {
    channel: 'channel-a' as string | null,
    create: jest.fn<Promise<PayoutResult>, [PayoutRequest]>(),
    findByReference: jest.fn<Promise<PayoutResult[]>, [string]>(),
    get: jest.fn<Promise<PayoutResult>, [string]>(),
    getBalance: jest.fn(),
  };
  const refunds = {
    lockRefund: jest.fn(),
    completeRefund: jest.fn(),
    failRefundTransfer: jest.fn(),
  };
  const payouts = {
    lockPayout: jest.fn(),
    completeTransfer: jest.fn(),
    failTransfer: jest.fn(),
  };
  const notifications = { activeAdminIds: jest.fn(), stage: jest.fn() };
  const service = new BankTransferService(
    { manager } as unknown as DataSource,
    gateway,
    refunds as never,
    payouts as never,
    notifications as never,
  );

  const ago = (ms: number) => new Date(Date.now() - ms);
  const LATER = RESEND_AFTER_MS + 1000;
  const given = (changes: Partial<Row> = {}): Row => {
    const row: Row = {
      id: 1,
      kind: BankTransferKind.REFUND,
      sourceId: 7,
      attempt: 1,
      lockKey: 'REFUND:7',
      referenceId: 'RF-7-1-abcdef12',
      idempotencyKey: 'key-1',
      amount: 5000,
      bankBin: '970436',
      accountNumber: '0123456789',
      accountHolder: 'NGUYỄN VĂN ĐỨC',
      status: QUEUED,
      sendCount: 0,
      sentAt: null,
      channel: null,
      gatewayId: null,
      bankReference: null,
      recipientName: null,
      errorMessage: null,
      approvedBy: 99,
      lastCheckedAt: null,
      alertedAt: null,
      resolvedBy: null,
      resolveNote: null,
      completedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      ...changes,
    };
    manager.rows = [row];
    return row;
  };
  const sending = (changes: Partial<Row> = {}) =>
    given({
      status: SENDING,
      sendCount: 1,
      sentAt: ago(LATER),
      channel: 'channel-a',
      ...changes,
    });
  const answer = (
    states: PayoutState[] = ['PENDING'],
    transaction: object = {},
    changes: Partial<PayoutResult> = {},
  ): PayoutResult => ({
    id: 'gw-1',
    referenceId: 'RF-7-1-abcdef12',
    state: 'PENDING',
    transactions: states.map((state) => ({
      state,
      amount: 5000,
      bankBin: '970436',
      accountNumber: '0123456789',
      recipientName: 'NGUYEN VAN DUC',
      bankReference: 'FT1',
      errorMessage: null,
      ...transaction,
    })),
    ...changes,
  });
  const lost = new PayoutUnknownError('socket hang up');
  const alerts = () => {
    const calls = notifications.stage.mock.calls as [
      { eventKey: string; audience: string }[],
    ][];
    for (const [[{ audience }]] of calls) expect(audience).toBe('cms');
    return [
      ...new Set(calls.map(([[{ eventKey }]]) => eventKey.split(':')[2])),
    ];
  };
  const advance = () => service.advance(1).catch(() => undefined);

  beforeEach(() => {
    jest.resetAllMocks();
    gateway.channel = 'channel-a';
    gateway.findByReference.mockResolvedValue([]);
    notifications.activeAdminIds.mockResolvedValue([99]);
  });

  describe('sending', () => {
    it('commits SENDING before the call, then completes the source', async () => {
      const row = given();
      gateway.create.mockImplementation(() => {
        expect(row).toMatchObject({
          status: SENDING,
          sendCount: 1,
          channel: 'channel-a',
        });
        expect(row.sentAt).toBeInstanceOf(Date);
        return Promise.resolve(answer(['SUCCEEDED']));
      });
      await service.advance(1);
      expect(row).toMatchObject({
        status: SUCCEEDED,
        gatewayId: 'gw-1',
        bankReference: 'FT1',
        lockKey: 'REFUND:7', // still blocks a second transfer
      });
      expect(refunds.completeRefund).toHaveBeenCalledTimes(1);
      expect(alerts()).toEqual([]);
      const [request] = gateway.create.mock.calls[0];
      expect(request.description).toMatch(/^[A-Z0-9 ]{1,25}$/);
    });

    it('waits while the gateway is still working or holding it', async () => {
      const row = given();
      gateway.create.mockResolvedValue(answer(['PENDING']));
      await service.advance(1);
      expect(row.status).toBe(SENT);
      gateway.get.mockResolvedValue(answer(['PENDING']));
      await service.advance(1);
      expect(row.status).toBe(SENT);
      expect(refunds.completeRefund).not.toHaveBeenCalled();
      gateway.get.mockResolvedValue(answer(['FAILED']));
      await service.advance(1);
      expect(row).toMatchObject({ status: FAILED, lockKey: null });
      expect(alerts()).toEqual(['failed']);
    });

    it('does nothing without a configured channel', async () => {
      gateway.channel = null;
      const row = given();
      await service.advance(1);
      expect(row).toMatchObject({ status: QUEUED, sendCount: 0 });
      expect(gateway.create).not.toHaveBeenCalled();
    });
  });

  describe('never paying twice', () => {
    it('finds the transfer when only the answer was lost', async () => {
      const row = given();
      gateway.create.mockRejectedValue(lost);
      gateway.findByReference.mockResolvedValue([answer(['SUCCEEDED'])]);
      await service.advance(1);
      expect(row.status).toBe(SUCCEEDED);
      expect(gateway.create).toHaveBeenCalledTimes(1);
    });

    it('resends with the same keys only after a successful lookup', async () => {
      const row = given();
      gateway.create.mockRejectedValue(lost);
      await advance();
      expect(row).toMatchObject({ status: SENDING, sendCount: 1 });
      await advance(); // too early
      expect(gateway.create).toHaveBeenCalledTimes(1);

      row.sentAt = ago(LATER);
      gateway.findByReference.mockRejectedValueOnce(lost);
      await advance(); // lookup failed: we know nothing
      expect(gateway.create).toHaveBeenCalledTimes(1);

      await advance();
      expect(gateway.create).toHaveBeenCalledTimes(2);
      const [[first], [second]] = gateway.create.mock.calls;
      expect(second).toEqual(first);
      expect(row.lockKey).toBe('REFUND:7');
    });

    it('fails at once when the first request is clearly refused', async () => {
      const row = given();
      gateway.create.mockRejectedValue(
        new PayoutRejectedError('Sai 0123456789'),
      );
      await service.advance(1);
      expect(row).toMatchObject({
        status: FAILED,
        lockKey: null,
        errorMessage: 'Sai ****',
      });
      expect(refunds.failRefundTransfer).toHaveBeenCalledWith(7);
      expect(alerts()).toEqual(['failed']);
    });

    it('keeps the lock when a RESEND is refused, e.g. "key already used"', async () => {
      const row = sending();
      gateway.create.mockRejectedValue(new PayoutRejectedError('key exists'));
      await advance();
      expect(row).toMatchObject({
        status: SENDING,
        sendCount: 2,
        lockKey: 'REFUND:7',
      });
      expect(refunds.failRefundTransfer).not.toHaveBeenCalled();
    });

    it('keeps the lock when a refusal cannot be double checked', async () => {
      const row = given();
      gateway.create.mockRejectedValue(new PayoutRejectedError('no'));
      gateway.findByReference.mockRejectedValue(lost);
      await advance();
      expect(row).toMatchObject({ status: SENDING, lockKey: 'REFUND:7' });
    });

    it('stops resending after the limit and asks an admin', async () => {
      const row = sending({ sendCount: MAX_SENDS });
      await advance();
      expect(row).toMatchObject({ status: SENDING, lockKey: 'REFUND:7' });
      expect(row.alertedAt).toBeInstanceOf(Date);
      row.sentAt = ago(LATER);
      await advance();
      expect(gateway.create).not.toHaveBeenCalled();
      expect(alerts()).toEqual(['stuck']);
    });

    it('never fails an old transfer by itself', async () => {
      const row = sending({ createdAt: ago(OVERDUE_MS + 1000) });
      await advance();
      expect(row).toMatchObject({ status: SENDING, lockKey: 'REFUND:7' });
      expect(gateway.create).not.toHaveBeenCalled();
      expect(alerts()).toEqual(['stuck']);
      // It is still followed: a late success completes it.
      gateway.findByReference.mockResolvedValue([answer(['SUCCEEDED'])]);
      await advance();
      expect(row.status).toBe(SUCCEEDED);
    });

    it('lets only one of two workers send', async () => {
      const row = given();
      gateway.create.mockResolvedValue(answer());
      await Promise.all([service.advance(1), service.advance(1)]);
      expect(gateway.create).toHaveBeenCalledTimes(1);

      Object.assign(row, sending());
      gateway.create.mockClear();
      await Promise.all([advance(), advance()]);
      expect(gateway.create).toHaveBeenCalledTimes(1);
    });

    it.each([SENDING, SENT])(
      'does not touch a %s transfer of another channel',
      async (status) => {
        const row = sending({
          status,
          gatewayId: status === SENT ? 'gw-1' : null,
        });
        gateway.channel = 'channel-b';
        await advance();
        expect(gateway.create).not.toHaveBeenCalled();
        expect(gateway.findByReference).not.toHaveBeenCalled();
        expect(row).toMatchObject({ status, lockKey: 'REFUND:7' });
        expect(alerts()).toEqual(['stuck']);
        await expect(
          service.resolve(1, 5, { outcome: 'NOT_SENT', note: 'x' }),
        ).rejects.toThrow(ConflictException);
      },
    );

    it.each([
      ['another amount', answer(['SUCCEEDED'], { amount: 1 })],
      ['another bank', answer(['SUCCEEDED'], { bankBin: '970422' })],
      ['another account', answer(['FAILED'], { accountNumber: '999999' })],
      ['several transactions', answer(['FAILED', 'SUCCEEDED'])],
      ['another reference', answer(['SUCCEEDED'], {}, { referenceId: 'RF-8' })],
    ])('stops at a mismatch: %s', async (_, result) => {
      const row = given();
      gateway.create.mockResolvedValue(result);
      await service.advance(1);
      expect([SENDING, SENT]).toContain(row.status);
      expect(row.lockKey).toBe('REFUND:7');
      expect(refunds.completeRefund).not.toHaveBeenCalled();
      expect(refunds.failRefundTransfer).not.toHaveBeenCalled();
      expect(alerts()).toEqual(['mismatch']);
    });

    it('stops when the reference matches several transfers', async () => {
      const row = sending();
      gateway.findByReference.mockResolvedValue([
        answer(['FAILED']),
        answer(['SUCCEEDED'], {}, { id: 'gw-2' }),
      ]);
      await advance();
      expect(row).toMatchObject({ status: SENDING, lockKey: 'REFUND:7' });
      expect(alerts()).toEqual(['mismatch']);
    });
  });

  it('completes but warns when the money went to another name', async () => {
    const row = given();
    gateway.create.mockResolvedValue(
      answer(['SUCCEEDED'], { recipientName: 'TRAN THI B' }),
    );
    await service.advance(1);
    expect(row).toMatchObject({
      status: SUCCEEDED,
      recipientName: 'TRAN THI B',
    });
    expect(alerts()).toEqual(['name']);
  });

  it('alerts when a known result can never be recorded', async () => {
    // E.g. the bank reference was typed on another payout by mistake.
    const row = sending({
      status: SENT,
      gatewayId: 'gw-1',
      createdAt: ago(OVERDUE_MS + 1000),
    });
    gateway.get.mockResolvedValue(answer(['SUCCEEDED']));
    refunds.completeRefund.mockImplementation(() => {
      Object.assign(row, { status: SENT }); // the transaction rolls back
      return Promise.reject(new ConflictException());
    });
    await advance();
    expect(alerts()).toEqual(['stuck']);
    expect(row.alertedAt).toBeInstanceOf(Date);
  });

  it('still sends an old approval once the channel is back', async () => {
    const row = given({ createdAt: ago(OVERDUE_MS + 1000) });
    gateway.channel = null;
    await service.advance(1);
    expect(alerts()).toEqual(['unsent']);
    gateway.channel = 'channel-a';
    gateway.create.mockResolvedValue(answer(['SUCCEEDED']));
    await service.advance(1);
    expect(row.status).toBe(SUCCEEDED);
  });

  it('looks for a twin before believing that a resent transfer failed', async () => {
    const twins = [answer(['FAILED']), answer(['PENDING'], {}, { id: 'gw-2' })];
    const row = sending({ status: SENT, gatewayId: 'gw-1', sendCount: 2 });
    gateway.get.mockResolvedValue(twins[0]);
    gateway.findByReference.mockResolvedValue(twins);
    await advance();
    expect(row).toMatchObject({ status: SENT, lockKey: 'REFUND:7' });

    // The same when the resend itself answers with a failure.
    const resent = sending();
    gateway.findByReference.mockResolvedValueOnce([]);
    gateway.create.mockResolvedValue(twins[0]);
    await advance();
    expect(resent).toMatchObject({ status: SENDING, lockKey: 'REFUND:7' });
    expect(alerts()).toEqual(['mismatch']);
  });

  it('rechecks old attempts before any new payment', async () => {
    const approve = () => service.approveRefund(7, 5, { fingerprint: 'x' });
    const manual = () => service.assertNoLiveTransfer(row.kind, 7);
    const refused = { status: FAILED, lockKey: null, sendCount: 1 };
    let row = sending(refused);
    gateway.findByReference.mockResolvedValue([answer(['SUCCEEDED'])]);
    await expect(approve()).rejects.toThrow('có thể vẫn còn hiệu lực');
    await expect(manual()).rejects.toThrow('có thể vẫn còn hiệu lực');
    // Paying by hand is the way out when payOS cannot be reached.
    gateway.findByReference.mockRejectedValue(lost);
    await expect(manual()).resolves.toBeUndefined();
    gateway.channel = null;
    await expect(manual()).resolves.toBeUndefined();
    // A failure the old channel itself reported does not block a new one.
    gateway.channel = 'channel-b';
    row = sending(refused);
    refunds.lockRefund.mockRejectedValue(new Error('reached'));
    await expect(approve()).rejects.toThrow('reached');
  });

  it('stops the run when the gateway asks to slow down', async () => {
    given();
    manager.rows.push({ ...manager.rows[0], id: 2 });
    gateway.create.mockRejectedValue(new PayoutUnknownError('429', true));
    gateway.findByReference.mockRejectedValue(
      new PayoutUnknownError('429', true),
    );
    await service.tick();
    expect(gateway.create).toHaveBeenCalledTimes(1);
  });

  describe('resolving by hand', () => {
    const alerted = { alertedAt: new Date() };
    const sent: ResolveTransferDto = {
      outcome: 'SENT',
      transferReference: 'FT9',
      note: 'ok',
    };
    const notSent: ResolveTransferDto = { outcome: 'NOT_SENT', note: 'ok' };
    const decide = (dto: ResolveTransferDto) => service.resolve(1, 5, dto);

    it.each<[string, PayoutResult[], boolean, boolean]>([
      // gateway says, answers, SENT allowed, NOT_SENT allowed
      ['still working', [answer(['PENDING'])], false, false],
      ['accepted, no transaction', [answer([])], false, false],
      ['succeeded', [answer(['SUCCEEDED'])], true, false],
      ['failed', [answer(['FAILED'])], false, true],
      ['one of two succeeded', [answer(['FAILED', 'SUCCEEDED'])], true, false],
      ['all failed', [answer(['FAILED']), answer(['FAILED'])], false, true],
      ['unknown to payOS for a day', [], true, true],
    ])('%s', async (_, results, sentOk, notSentOk) => {
      for (const [dto, allowed] of [
        [sent, sentOk],
        [notSent, notSentOk],
      ] as const) {
        const row = sending({ ...alerted, sentAt: ago(OVERDUE_MS + 1000) });
        gateway.findByReference.mockResolvedValue(results);
        if (!allowed) {
          await expect(decide(dto)).rejects.toThrow(ConflictException);
          expect(row).toMatchObject({ status: SENDING, lockKey: 'REFUND:7' });
          continue;
        }
        await decide(dto);
        expect(row).toMatchObject(
          dto === sent
            ? { status: SUCCEEDED, lockKey: 'REFUND:7', resolvedBy: 5 }
            : { status: FAILED, lockKey: null, resolvedBy: 5 },
        );
      }
    });

    it('needs an alert, a working lookup and a day without news', async () => {
      sending({ sentAt: ago(OVERDUE_MS + 1000) });
      await expect(decide(notSent)).rejects.toThrow(ConflictException);
      sending({ ...alerted, sentAt: ago(OVERDUE_MS - 60_000) });
      await expect(decide(notSent)).rejects.toThrow(ConflictException);
      const row = sending({ ...alerted, sentAt: ago(OVERDUE_MS + 1000) });
      gateway.findByReference.mockRejectedValue(lost);
      await expect(decide(notSent)).rejects.toThrow(
        ServiceUnavailableException,
      );
      expect(row.lockKey).toBe('REFUND:7');
    });

    it('cancels only what was never sent', async () => {
      const row = given();
      await service.cancel(1, 5);
      expect(row).toMatchObject({ status: FAILED, lockKey: null });
      expect(alerts()).toEqual([]);
      sending();
      await expect(service.cancel(1, 5)).rejects.toThrow(ConflictException);
    });

    it('checks old hand-closed attempts before paying again', async () => {
      const approve = () => service.approveRefund(7, 5, { fingerprint: 'x' });
      const closed = { status: FAILED, resolvedBy: 5, lockKey: null };
      sending(closed);
      gateway.findByReference.mockResolvedValue([answer(['PENDING'])]);
      await expect(approve()).rejects.toThrow('có thể vẫn còn hiệu lực');
      gateway.findByReference.mockRejectedValue(lost);
      await expect(approve()).rejects.toThrow(ServiceUnavailableException);
      gateway.channel = 'channel-b';
      await expect(approve()).rejects.toThrow('có thể vẫn còn hiệu lực');
      gateway.channel = null;
      await expect(approve()).rejects.toThrow(ServiceUnavailableException);
      expect(refunds.lockRefund).not.toHaveBeenCalled();
    });
  });
});
