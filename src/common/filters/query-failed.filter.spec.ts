import { ArgumentsHost, Logger } from '@nestjs/common';
import { AbstractHttpAdapter } from '@nestjs/core';
import { QueryFailedError } from 'typeorm';
import { inspect } from 'util';
import { QueryFailedFilter } from './query-failed.filter';

it('logs a failed query without its parameters', () => {
  const log = jest.spyOn(Logger.prototype, 'error').mockImplementation();
  const adapter = { isHeadersSent: () => false, reply: jest.fn() };
  const driverError = Object.assign(new Error('Lock wait timeout'), {
    sql: "UPDATE t SET accountNumber = '0123456789'",
  });

  new QueryFailedFilter(adapter as unknown as AbstractHttpAdapter).catch(
    new QueryFailedError(
      'UPDATE t SET accountNumber = ?',
      ['0123456789'],
      driverError,
    ),
    { getArgByIndex: () => ({}) } as unknown as ArgumentsHost,
  );

  const logged = inspect(log.mock.calls, { depth: 9 });
  log.mockRestore();
  expect(logged).toContain('Lock wait timeout');
  expect(logged).toContain('accountNumber = ?');
  expect(logged).not.toContain('0123456789');
  expect(adapter.reply).toHaveBeenCalledWith(
    expect.anything(),
    expect.anything(),
    500,
  );
});
