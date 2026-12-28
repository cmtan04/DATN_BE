import { ConfigService } from '@nestjs/config';
import {
  PayoutRejectedError,
  PayoutUnknownError,
} from '@/common/interfaces/payout-gateway.interface';
import { PayosPayoutService } from './payos-payout.service';

const KEYS = {
  PAYOS_PAYOUT_CLIENT_ID: 'payout-client',
  PAYOS_PAYOUT_API_KEY: 'payout-secret-api',
  PAYOS_PAYOUT_CHECKSUM_KEY: 'payout-secret-checksum',
};
const make = (values: Record<string, string | undefined> = KEYS) =>
  new PayosPayoutService({
    get: (key: string) => values[key],
  } as unknown as ConfigService);

const request = {
  referenceId: 'RF-1-1-abcdef12',
  idempotencyKey: 'key-1',
  amount: 5000,
  description: 'STAYHUB HOAN COC 1',
  bankBin: '970436',
  accountNumber: '0123456789',
};
const transaction = {
  id: 't1',
  referenceId: request.referenceId,
  amount: 5000,
  description: 'x',
  toBin: '970436',
  toAccountNumber: '0123456789',
  toAccountName: 'NGUYEN VAN A',
  reference: 'FT1',
  transactionDatetime: null,
  errorMessage: null,
  errorCode: null,
  state: 'SUCCEEDED',
};
const payout = (changes: object = {}) => ({
  id: 'p1',
  referenceId: request.referenceId,
  transactions: [transaction],
  category: null,
  approvalState: 'COMPLETED',
  createdAt: '2026-12-22T00:00:00Z',
  ...changes,
});
const list = (payouts: object[]) => ({
  pagination: { limit: 10, offset: 0, total: payouts.length, count: 1 },
  payouts,
});

describe('PayosPayoutService', () => {
  const fetchMock = jest.fn();
  const originalFetch = global.fetch;
  const reply = (status: number, body: object) =>
    fetchMock.mockImplementation(() =>
      Promise.resolve(new Response(JSON.stringify(body), { status })),
    );
  const ok = (data: unknown) => reply(200, { code: '00', desc: 'ok', data });
  const failure = async (run: Promise<unknown>): Promise<Error> =>
    run.then(
      () => {
        throw new Error('expected a failure');
      },
      (error: Error) => error,
    );

  beforeEach(() => {
    fetchMock.mockReset();
    global.fetch = fetchMock;
  });
  afterAll(() => {
    global.fetch = originalFetch;
  });

  it.each(Object.keys(KEYS))(
    'is off when %s is missing, even if the collection keys exist',
    async (key) => {
      process.env.PAYOS_CLIENT_ID ??= 'collection';
      for (const value of [undefined, '', '  ']) {
        const service = make({ ...KEYS, [key]: value });
        expect(service.channel).toBeNull();
        expect(await failure(service.create(request))).toBeInstanceOf(
          PayoutUnknownError,
        );
      }
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it('marks the channel without revealing the client id', () => {
    expect(make().channel).toMatch(/^[0-9a-f]{12}$/);
    expect(make().channel).toBe(make().channel);
    expect(make({ ...KEYS, PAYOS_PAYOUT_CLIENT_ID: 'other' }).channel).not.toBe(
      make().channel,
    );
  });

  it('sends our reference and idempotency key once', async () => {
    ok(payout());
    const result = await make().create(request);
    expect(result).toEqual({
      id: 'p1',
      referenceId: request.referenceId,
      state: 'PENDING',
      transactions: [
        {
          state: 'SUCCEEDED',
          amount: 5000,
          bankBin: '970436',
          accountNumber: '0123456789',
          recipientName: 'NGUYEN VAN A',
          bankReference: 'FT1',
          errorMessage: null,
        },
      ],
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(new Headers(init.headers).get('x-idempotency-key')).toBe('key-1');
    expect(JSON.parse(init.body as string)).toMatchObject({
      referenceId: request.referenceId,
      amount: 5000,
      toBin: '970436',
      toAccountNumber: '0123456789',
    });
  });

  it.each([
    ['RECEIVED', 'PENDING'],
    ['PROCESSING', 'PENDING'],
    ['ON_HOLD', 'PENDING'],
    ['BRAND_NEW_STATE', 'PENDING'],
    ['SUCCEEDED', 'SUCCEEDED'],
    ['FAILED', 'FAILED'],
    ['CANCELLED', 'FAILED'],
    ['REVERSED', 'FAILED'],
  ])('maps a %s transaction to %s', async (state, expected) => {
    ok(payout({ transactions: [{ ...transaction, state }] }));
    const result = await make().get('p1');
    expect(result.transactions[0].state).toBe(expected);
  });

  it.each([
    ['REJECTED', 'FAILED'],
    ['CANCELLED', 'FAILED'],
    ['FAILED', 'FAILED'],
    ['COMPLETED', 'PENDING'],
    ['PROCESSING', 'PENDING'],
  ])('maps a %s payout to %s', async (approvalState, expected) => {
    ok(payout({ approvalState, transactions: [] }));
    expect((await make().get('p1')).state).toBe(expected);
  });

  it.each([
    [400, { code: '20', desc: 'Sai dữ liệu' }],
    [403, { code: '20', desc: 'IP không được phép' }],
    [200, { code: '601', desc: 'Số dư tài khoản không đủ' }],
    [200, { code: '602', desc: 'Số tiền dưới hạn mức tối thiểu' }],
    [200, { code: '603', desc: 'Vượt quá hạn mức chuyển trong ngày' }],
  ])('treats %s %j as a clear refusal', async (status, body) => {
    reply(status, body);
    expect(await failure(make().create(request))).toBeInstanceOf(
      PayoutRejectedError,
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    [200, { code: '700', desc: 'Khóa idempotency đã tồn tại' }],
    [200, { code: '999', desc: 'Hệ thống đang xử lý' }],
    [200, { code: '999', desc: 'Không thể kiểm tra số dư hoặc hạn mức' }],
    [401, { code: '401', desc: 'Unauthorized' }],
    [404, { code: '404', desc: 'Not found' }],
    [429, { code: '429', desc: 'Too many' }],
    [500, { code: '500', desc: 'Error' }],
  ])('treats %s %j as unknown', async (status, body) => {
    reply(status, body);
    const error = await failure(make().create(request));
    expect(error).toBeInstanceOf(PayoutUnknownError);
    expect((error as PayoutUnknownError).rateLimited).toBe(status === 429);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('treats a lost connection and a bad signature as unknown', async () => {
    fetchMock.mockRejectedValue(new Error('socket hang up'));
    expect(await failure(make().create(request))).toBeInstanceOf(
      PayoutUnknownError,
    );
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ code: '00', data: payout() }), {
        status: 200,
        headers: { 'x-signature': 'forged' },
      }),
    );
    expect(await failure(make().create(request))).toBeInstanceOf(
      PayoutUnknownError,
    );
  });

  it('looks a transfer up by our reference', async () => {
    ok(list([payout()]));
    expect(await make().findByReference(request.referenceId)).toHaveLength(1);
    expect(String((fetchMock.mock.calls[0] as unknown[])[0])).toContain(
      'referenceId=' + request.referenceId,
    );
    ok(list([]));
    expect(await make().findByReference(request.referenceId)).toEqual([]);
  });

  it('does not mistake an ignored filter for "not found"', async () => {
    ok(list([payout({ referenceId: 'RF-9-9-ffffffff' })]));
    expect(
      await failure(make().findByReference(request.referenceId)),
    ).toBeInstanceOf(PayoutUnknownError);
  });

  it('reads the balance as a number and refuses anything else', async () => {
    ok({
      accountNumber: '1',
      accountName: 'A',
      currency: 'VND',
      balance: '15000',
    });
    expect(await make().getBalance()).toEqual({
      balance: 15000,
      accountNumber: '1',
    });
    for (const balance of ['abc', '', undefined]) {
      ok({ accountNumber: '1', balance });
      expect(await failure(make().getBalance())).toBeInstanceOf(
        PayoutUnknownError,
      );
    }
  });

  it('never logs or returns keys and full account numbers', async () => {
    process.env.PAYOS_LOG = 'debug';
    const written: string[] = [];
    const spies = (['log', 'debug', 'info', 'warn', 'error'] as const).map(
      (level) =>
        jest
          .spyOn(console, level)
          .mockImplementation((...args) => written.push(JSON.stringify(args))),
    );
    const out = jest
      .spyOn(process.stdout, 'write')
      .mockImplementation((chunk) => Boolean(written.push(String(chunk))));
    reply(200, { code: '1', desc: 'Lỗi tài khoản 0123456789' });
    const error = await failure(make().create(request));
    [...spies, out].forEach((spy) => spy.mockRestore());
    delete process.env.PAYOS_LOG;
    const text = written.join() + error.message;
    expect(text).not.toContain('0123456789');
    expect(text).not.toContain('payout-secret');
  });
});
