jest.mock('nanoid', () => ({ customAlphabet: () => () => 'ERRORS0001' }));

import { INestApplication, Logger, ValidationPipe } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import request from 'supertest';
import { Subject } from 'rxjs';
import { QueryFailedError } from 'typeorm';
import { inspect } from 'util';
import { appError } from '@/common/errors/app-error';
import { VALIDATION_OPTIONS } from '@/common/errors/validation-error';
import { AppExceptionFilter } from '@/common/filters/app-exception.filter';
import { StreamAuthService } from '@/common/jwt/stream-auth.service';
import { THROTTLER_OPTIONS } from '@/common/throttle.config';
import { AuthController } from '@/controllers/auth.controller';
import { NotificationController } from '@/controllers/notification.controller';
import { AuthService } from '@/services/auth.service';
import { NotificationService } from '@/services/notification.service';

describe('Error responses (HTTP)', () => {
  let app: INestApplication;
  const auth = { signIn: jest.fn() };
  const streamAuth = {
    verifyNotificationSession: jest.fn(),
    assertNotRevoked: jest.fn(),
    createRevocationSignal: jest.fn(),
  };

  beforeEach(async () => {
    const module = await Test.createTestingModule({
      imports: [ThrottlerModule.forRoot(THROTTLER_OPTIONS)],
      controllers: [AuthController, NotificationController],
      providers: [
        { provide: APP_FILTER, useClass: AppExceptionFilter },
        { provide: APP_GUARD, useClass: ThrottlerGuard },
        { provide: AuthService, useValue: auth },
        { provide: NotificationService, useValue: {} },
        { provide: StreamAuthService, useValue: streamAuth },
        { provide: EventEmitter2, useValue: new EventEmitter2() },
      ],
    }).compile();
    app = module.createNestApplication();
    app.useGlobalPipes(new ValidationPipe(VALIDATION_OPTIONS));
    await app.init();
  });
  afterEach(() => app.close());

  const signIn = (body: object | string) =>
    request(app.getHttpServer())
      .post('/auth/sign-in')
      .set('Content-Type', 'application/json')
      .send(body);
  const account = { email: 'e2e-a@test.com', password: 'Password1' };

  it('keeps the old fields of a business error and adds its code', async () => {
    auth.signIn.mockRejectedValue(appError('AUTH_INVALID_CREDENTIALS'));
    await signIn(account).expect(401, {
      statusCode: 401,
      error: 'Unauthorized',
      code: 'AUTH_INVALID_CREDENTIALS',
      message: 'Email hoặc mật khẩu không chính xác',
    });
  });

  it('keeps the data that comes with an error', async () => {
    const processedAt = '2031-01-01T00:00:00.000Z';
    auth.signIn.mockRejectedValue(
      appError(
        'CHECKIN_ALREADY_DONE',
        { at: ' (07:00)' },
        { extra: { processedAt } },
      ),
    );
    const { body } = await signIn(account).expect(409);
    expect(body).toMatchObject({ error: 'Conflict', processedAt });
    expect(body.message).toBe(
      'Đơn đặt phòng đã được check-in trước đó (07:00)',
    );
  });

  it('names every wrong field, with message still a list', async () => {
    const { body } = await signIn({ email: 'a' }).expect(400);
    expect(body).toMatchObject({
      statusCode: 400,
      error: 'Bad Request',
      code: 'COMMON_VALIDATION',
    });
    const fields = (body.errors as { field: string }[]).map((e) => e.field);
    expect(new Set(fields)).toEqual(new Set(['email', 'password']));
    expect(body.message).toEqual(
      (body.errors as { message: string }[]).map((e) => e.message),
    );
    expect((body.message as string[]).join()).not.toMatch(/must|should/);
  });

  it.each([
    ['an unknown path', () => '/khong-ton-tai', 404, 'COMMON_NOT_FOUND'],
    [
      'a bad number in the path',
      () => '/notifications/stream/abc',
      400,
      'COMMON_BAD_REQUEST',
    ],
  ])('answers %s in Vietnamese', async (_, path, status, code) => {
    const { body } = await request(app.getHttpServer())
      .get(path())
      .expect(status);
    expect(body.code).toBe(code);
    expect(body.message).toMatch(/[à-ỹđ]/i);
  });

  it('answers broken and oversized JSON', async () => {
    expect((await signIn('{"email":').expect(400)).body.code).toBe(
      'COMMON_BAD_REQUEST',
    );
    const large = await signIn({ email: 'a'.repeat(200_000) }).expect(413);
    expect(large.body.code).toBe('UPLOAD_TOO_LARGE');
  });

  it('gives the rate limit a code', async () => {
    auth.signIn.mockResolvedValue({});
    for (let i = 0; i < 10; i++) await signIn(account);
    const { body } = await signIn(account).expect(429);
    expect(body.code).toBe('COMMON_TOO_MANY_REQUESTS');
  });

  describe('an open notification stream', () => {
    const listen = async (failure: Error) => {
      const log = jest.spyOn(Logger.prototype, 'error').mockImplementation();
      streamAuth.verifyNotificationSession.mockResolvedValue({
        userId: 1,
        jti: 'j',
        aud: 'client',
        expiresAt: Date.now() + 60_000,
      });
      streamAuth.createRevocationSignal.mockReturnValue(new Subject());
      // Late enough for the headers to be sent.
      streamAuth.assertNotRevoked.mockImplementation(
        () =>
          new Promise((_, reject) => setTimeout(() => reject(failure), 100)),
      );
      // Resolves only when the server closes the stream.
      const { text } = await request(app.getHttpServer())
        .get('/notifications/stream/1')
        .buffer(true)
        .parse((res, done) => {
          let all = '';
          res.on('data', (chunk: Buffer) => (all += chunk.toString()));
          res.on('end', () => done(null, all));
        })
        .then((res) => ({ text: res.body as string }));
      const logged = inspect(log.mock.calls, { depth: 9 });
      log.mockRestore();
      return { text, logged };
    };

    it('hides a failed query and logs it without parameters', async () => {
      const { text, logged } = await listen(
        new QueryFailedError(
          'SELECT 1 FROM t WHERE jti = ?',
          ['private-jti'],
          new Error('Lock wait timeout'),
        ),
      );
      expect(text).toContain('Hệ thống gặp sự cố');
      expect(text).not.toContain('Lock wait');
      expect(logged).toContain('Lock wait timeout');
      expect(logged).not.toContain('private-jti');
    });

    it('still says that the session ended', async () => {
      const { text } = await listen(appError('AUTH_SESSION_EXPIRED'));
      expect(text).toContain('Phiên đăng nhập đã hết hiệu lực');
    });
  });
});
