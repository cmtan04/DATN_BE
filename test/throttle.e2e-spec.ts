jest.mock('nanoid', () => ({ customAlphabet: () => () => 'THROTTLE01' }));

import { APP_GUARD } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import request from 'supertest';
import { THROTTLER_OPTIONS } from '@/common/throttle.config';
import { AuthController } from '@/controllers/auth.controller';
import { BookingProcessController } from '@/controllers/bookingProcess.controller';
import { OtpController } from '@/controllers/OTP.controller';
import { UserController } from '@/controllers/user.controller';

describe('Rate limit per IP (HTTP)', () => {
  let app: NestExpressApplication;

  beforeEach(async () => {
    const module = await Test.createTestingModule({
      imports: [ThrottlerModule.forRoot(THROTTLER_OPTIONS)],
      controllers: [
        AuthController,
        OtpController,
        UserController,
        BookingProcessController,
      ],
      providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
    })
      // Any service method resolves to an empty result; only the guard matters.
      .useMocker(
        () =>
          new Proxy(
            {},
            {
              get: (_, key) =>
                key === 'then' ? undefined : () => Promise.resolve({}),
            },
          ),
      )
      .compile();
    app = module.createNestApplication<NestExpressApplication>();
    app.set('trust proxy', 'loopback');
    await app.init();
  });

  afterEach(() => app.close());

  const post = (path: string, ip = '203.0.113.1') =>
    request(app.getHttpServer())
      .post(path)
      .set('X-Forwarded-For', ip)
      .send({ email: 'a@test.com', otp: '123456' });

  it.each([
    '/auth/sign-in',
    '/auth/sign-up',
    '/auth/verify-email',
    '/auth/owner-register',
    '/auth/reset-password',
    '/otp/send',
    '/otp/verify',
    '/users/me/change-password',
  ])('%s blocks the 11th call in a minute, per IP', async (path) => {
    for (let i = 0; i < 10; i++)
      expect((await post(path)).status).toBeLessThan(300);
    const blocked = await post(path).expect(429);
    expect(blocked.headers['retry-after']).toBeDefined();
    expect((await post(path, '203.0.113.2')).status).toBeLessThan(300);
  });

  it('never throttles PayOS webhooks and keeps a wide default elsewhere', async () => {
    for (let i = 0; i < 301; i++)
      await post('/transactions/webhook').expect(200);
    for (let i = 0; i < 300; i++) await post('/auth/refresh-token').expect(200);
    await post('/auth/refresh-token').expect(429);
  }, 30_000);
});
