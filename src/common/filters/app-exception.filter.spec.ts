import {
  ArgumentsHost,
  BadRequestException,
  ForbiddenException,
  HttpException,
  Logger,
  NotFoundException,
  PayloadTooLargeException,
} from '@nestjs/common';
import { AbstractHttpAdapter } from '@nestjs/core';
import { QueryFailedError } from 'typeorm';
import { inspect } from 'util';
import { appError } from '../errors/app-error';
import { AppExceptionFilter } from './app-exception.filter';

const send = (exception: unknown, headersSent = false) => {
  const log = jest.spyOn(Logger.prototype, 'error').mockImplementation();
  const adapter = {
    isHeadersSent: () => headersSent,
    reply: jest.fn(),
    end: jest.fn(),
  };
  new AppExceptionFilter(adapter as unknown as AbstractHttpAdapter).catch(
    exception,
    { getArgByIndex: () => ({}) } as unknown as ArgumentsHost,
  );
  const logged = inspect(log.mock.calls, { depth: 9 });
  const logCount = log.mock.calls.length;
  log.mockRestore();
  const [, body, status] = (adapter.reply.mock.calls[0] ?? []) as [
    unknown,
    Record<string, unknown>,
    number,
  ];
  return { adapter, body, status, logged, logCount };
};

it('sends an error of the catalog unchanged', () => {
  const error = appError('BOOKING_NOT_FOUND');
  const { body, status, logCount } = send(error);
  expect(status).toBe(404);
  expect(body).toEqual(error.getResponse());
  expect(logCount).toBe(0);
});

it.each([
  [new BadRequestException('Validation failed'), 400, 'COMMON_BAD_REQUEST'],
  [new ForbiddenException(), 403, 'AUTH_FORBIDDEN'],
  [new NotFoundException('Cannot GET /x'), 404, 'COMMON_NOT_FOUND'],
  [new PayloadTooLargeException('File too large'), 413, 'UPLOAD_TOO_LARGE'],
  [new HttpException('Too many', 429), 429, 'COMMON_TOO_MANY_REQUESTS'],
  [new HttpException("I'm a teapot", 418), 418, 'COMMON_BAD_REQUEST'],
  // body-parser: not an HttpException, but it knows its status.
  [
    Object.assign(new Error('request entity too large'), { statusCode: 413 }),
    413,
    'UPLOAD_TOO_LARGE',
  ],
])('replaces the text of %s', (exception, status, code) => {
  const sent = send(exception);
  expect(sent.status).toBe(status);
  expect(sent.body).toMatchObject({ statusCode: status, code });
  expect(sent.body.message).toMatch(/[à-ỹđ]/i);
  expect(sent.body.message).not.toBe(exception.message);
  expect(sent.logCount).toBe(0);
});

it('keeps the original of an unexpected error for the log', () => {
  const { body, status, logged } = send(new Error('secret detail'));
  expect(status).toBe(500);
  expect(body.code).toBe('COMMON_INTERNAL');
  expect(JSON.stringify(body)).not.toContain('secret detail');
  expect(logged).toContain('secret detail');
});

it('logs the cause of a server error of the catalog', () => {
  const cause = new Error('PAYOS_KEY missing');
  const { body, logged } = send(
    appError('COMMON_NOT_CONFIGURED', undefined, { cause }),
  );
  expect(JSON.stringify(body)).not.toContain('PAYOS_KEY');
  expect(logged).toContain('PAYOS_KEY missing');
});

it('does not answer twice', () => {
  const { adapter } = send(new Error('late'), true);
  expect(adapter.reply).not.toHaveBeenCalled();
  expect(adapter.end).toHaveBeenCalled();
});

it('logs a failed query without its parameters', () => {
  const driverError = Object.assign(new Error('Lock wait timeout'), {
    sql: "UPDATE t SET accountNumber = '0123456789'",
  });
  const { logged, status } = send(
    new QueryFailedError(
      'UPDATE t SET accountNumber = ?',
      ['0123456789'],
      driverError,
    ),
  );
  expect(logged).toContain('Lock wait timeout');
  expect(logged).toContain('accountNumber = ?');
  expect(logged).not.toContain('0123456789');
  expect(status).toBe(500);
});

it('hides the value of a duplicate key', () => {
  const { logged } = send(
    new QueryFailedError(
      'INSERT INTO t VALUES (?)',
      ['a@b.vn'],
      new Error("Duplicate entry 'a@b.vn' for key 't.email'"),
    ),
  );
  expect(logged).toContain("for key 't.email'");
  expect(logged).not.toContain('a@b.vn');
});
