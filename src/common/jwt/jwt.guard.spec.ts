import { Logger } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { QueryFailedError } from 'typeorm';
import { inspect } from 'util';
import { JwtAuthGuard } from './jwt.guard';

it('logs a failed session check without the session id', () => {
  const log = jest.spyOn(Logger.prototype, 'error').mockImplementation();
  const failure = new QueryFailedError(
    'SELECT 1 WHERE jti = ?',
    ['private-jti'],
    Object.assign(new Error('Lock wait timeout'), {
      sql: "SELECT 1 WHERE jti = 'private-jti'",
    }),
  );
  expect(() =>
    new JwtAuthGuard(new Reflector()).handleRequest(failure, null, undefined),
  ).toThrow(failure);
  const logged = inspect(log.mock.calls, { depth: 9 });
  log.mockRestore();
  expect(logged).toContain('Lock wait timeout');
  expect(logged).not.toContain('private-jti');
});
