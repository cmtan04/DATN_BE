import {
  CanActivate,
  ExecutionContext,
  INestApplication,
  Injectable,
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import { APP_GUARD, Reflector } from '@nestjs/core';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { JwtService } from '@nestjs/jwt';
import { SwaggerModule } from '@nestjs/swagger';
import { Test } from '@nestjs/testing';
import { firstValueFrom } from 'rxjs';
import type { Request } from 'express';
import request from 'supertest';
import { NotificationType } from '@/assets/enum/notification.enum';
import { UserRole, UserStatus } from '@/assets/enum/user.enum';
import { IS_PUBLIC_KEY } from '@/common/decorators/public.decorator';
import { StreamAuthService } from '@/common/jwt/stream-auth.service';
import { NotificationController } from '@/controllers/notification.controller';
import { NotificationRepository } from '@/repositories/notification.repository';
import { NotificationService } from '@/services/notification.service';

const jwt = new JwtService({ secret: 'uc02-e2e-fixture-only' });
const events = new EventEmitter2();
const markRead = jest.fn();
const markAllRead = jest.fn();
const now = new Date();
const roles = { 1: UserRole.USER, 2: UserRole.ADMIN, 3: UserRole.OWNER };
const token = (id = 1, aud = 'client', jti = 'fixture') =>
  jwt.sign({ sub: id, aud }, { jwtid: jti, expiresIn: '10m' });

@Injectable()
class FixtureGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly streams: StreamAuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (this.reflector.get<boolean>(IS_PUBLIC_KEY, context.getHandler()))
      return true;
    const req = context.switchToHttp().getRequest<Request>();
    const header = req.headers.authorization;
    if (!header?.startsWith('Bearer ')) throw new UnauthorizedException();
    const session = await this.streams.verifyStreamToken(header.slice(7));
    Object.assign(req, {
      user: { id: session.userId, aud: session.aud, role: session.role },
    });
    return true;
  }
}

describe('UC-02 Notifications HTTP', () => {
  let app: INestApplication;
  let read: boolean;
  const blacklist = new Set<string>();
  const item = (
    id: number,
    userId: number,
    audience: 'client' | 'cms' | null = null,
  ) => ({
    id,
    userId,
    title: 'Title',
    message: 'Body',
    isRead: read,
    type: NotificationType.GENERAL,
    audience,
    createdAt: now,
    updatedAt: now,
  });
  const api = () => request(app.getHttpServer());

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [NotificationController],
      providers: [
        NotificationService,
        { provide: APP_GUARD, useClass: FixtureGuard },
        { provide: EventEmitter2, useValue: events },
        {
          provide: StreamAuthService,
          useFactory: () =>
            new StreamAuthService(
              jwt,
              {
                findOne: ({
                  where: { id },
                }: {
                  where: { id: keyof typeof roles };
                }) =>
                  Promise.resolve(
                    roles[id] === undefined
                      ? null
                      : {
                          id,
                          userRole: roles[id],
                          status: UserStatus.ACTIVE,
                          isEmailVerified: true,
                        },
                  ),
              } as never,
              {
                exists: ({ where: { jti } }: { where: { jti: string } }) =>
                  Promise.resolve(jti === 'revoked' || blacklist.has(jti)),
              } as never,
              events,
            ),
        },
        {
          provide: NotificationRepository,
          useValue: {
            findByUserId: (userId: number, audience: string) =>
              Promise.resolve(
                [item(8, 1), item(31, 3, 'client'), item(32, 3, 'cms')].filter(
                  (row) =>
                    row.userId === userId &&
                    [audience, null].includes(row.audience),
                ),
              ),
            findById: (id: number) =>
              Promise.resolve(
                id === 8 ? item(id, 1) : id === 32 ? item(id, 3, 'cms') : null,
              ),
            markRead: markRead.mockImplementation(() => {
              read = true;
              return Promise.resolve();
            }),
            markAllRead,
            mapResponse: (row: unknown) => row,
            upsertDeviceToken: ({
              userId,
              token: key,
              platform,
              provider,
            }: {
              userId: number;
              token: string;
              platform: string;
              provider: string;
            }) =>
              Promise.resolve({
                id: 6,
                userId,
                platform,
                ...(provider === 'fcm' ? { provider } : { token: key }),
              }),
          },
        },
      ],
    }).compile();
    app = module.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ transform: true, whitelist: true }),
    );
    await app.init();
  });

  beforeEach(() => {
    read = false;
    blacklist.clear();
    markRead.mockClear();
    markAllRead.mockReset().mockResolvedValue(4);
  });
  afterAll(async () => {
    if (app) await app.close();
  });

  it('preserves legacy arrays and returns unreadCount from scoped items on opt-in', async () => {
    await api().get('/notifications/me').expect(401);
    const first = await api()
      .get('/notifications/me')
      .auth(token(), { type: 'bearer' })
      .expect(200);
    expect(first.body).toEqual([expect.objectContaining({ id: 8, userId: 1 })]);
    await api()
      .get('/notifications/me?includeUnreadCount=false')
      .auth(token(), { type: 'bearer' })
      .expect(200, first.body);
    const count = await api()
      .get('/notifications/me?includeUnreadCount=true')
      .auth(token(), { type: 'bearer' })
      .expect(200);
    expect(count.body).toEqual({ items: first.body, unreadCount: 1 });
    await api()
      .get('/notifications/me?includeUnreadCount=true')
      .auth(token(2, 'cms'), { type: 'bearer' })
      .expect(200, { items: [], unreadCount: 0 });
    await api()
      .get('/notifications/me?includeUnreadCount=1')
      .auth(token(), { type: 'bearer' })
      .expect(400);
  });

  it('marks only owned alerts and does not mark twice', async () => {
    const patch = (id: number, jwtToken = token()) =>
      api()
        .patch('/notifications/' + id + '/read')
        .auth(jwtToken, { type: 'bearer' });
    await patch(8, token(2, 'cms')).expect(403);
    await patch(9).expect(404);
    await patch(8).expect(200);
    await patch(8).expect(200);
    expect(markRead).toHaveBeenCalledTimes(1);
    const result = await api()
      .get('/notifications/me?includeUnreadCount=true')
      .auth(token(), { type: 'bearer' })
      .expect(200);
    expect(result.body).toMatchObject({ unreadCount: 0 });
  });

  it('marks everything of the account and side in the token', async () => {
    await api().patch('/notifications/read-all').expect(401);
    expect(markAllRead).not.toHaveBeenCalled();
    const legacy = jwt.sign({ sub: 3 }, { jwtid: 'legacy', expiresIn: '10m' });
    for (const jwtToken of [token(3, 'client'), token(3, 'cms'), legacy])
      await api()
        .patch('/notifications/read-all?userId=1&audience=cms')
        .send({ userId: 1, audience: 'cms' })
        .auth(jwtToken, { type: 'bearer' })
        .expect(200, { updated: 4 });
    expect(markAllRead.mock.calls).toEqual([
      [3, 'client'],
      [3, 'cms'],
      [3, 'client'],
    ]);
  });

  it('takes the side from the token, in the list, in mark-read and in the stream', async () => {
    const legacy = jwt.sign({ sub: 3 }, { jwtid: 'legacy', expiresIn: '10m' });
    for (const [jwtToken, id] of [
      [token(3, 'client'), 31],
      [token(3, 'cms'), 32],
      [legacy, 31],
    ] as const) {
      const { body } = await api()
        .get('/notifications/me?audience=cms')
        .auth(jwtToken, { type: 'bearer' })
        .expect(200);
      expect((body as { id: number }[]).map((row) => row.id)).toEqual([id]);
    }
    const read = (jwtToken: string) =>
      api().patch('/notifications/32/read').auth(jwtToken, { type: 'bearer' });
    await read(token(3, 'client')).expect(404);
    await read(token(3, 'cms')).expect(200);

    const controller = app.get(NotificationController);
    const seen: Record<string, number[]> = { client: [], cms: [] };
    const open = await Promise.all(
      Object.keys(seen).map(async (aud) =>
        (await controller.streamNotifications(3, token(3, aud))).subscribe(
          ({ data }) => seen[aud].push((data as { id: number }).id),
        ),
      ),
    );
    try {
      await new Promise<void>((resolve) => setImmediate(resolve));
      for (const [id, audience] of [
        [1, 'client'],
        [2, 'cms'],
        [3, null],
      ] as const)
        events.emit('notification.3', item(id, 3, audience));
      expect(seen).toEqual({ client: [1, 3], cms: [2, 3] });
    } finally {
      for (const subscription of open) subscription.unsubscribe();
    }
  });

  it('rejects wrong-account, revoked or cross-scope SSE connections', async () => {
    const stream = (id: number, jwtToken: string) =>
      api()
        .get('/notifications/stream/' + id)
        .query({ token: jwtToken, audience: 'client' });
    await stream(2, token()).expect(403);
    await stream(1, token(1, 'client', 'revoked')).expect(401);
    await stream(2, token(2, 'cms')).expect(403);
    await api()
      .get('/notifications/stream/2')
      .query({ token: token(2, 'client') })
      .expect(403);
    await api()
      .get('/notifications/stream/1')
      .query({ token: token(), audience: 'invalid' })
      .expect(400);
  });

  it('keeps legacy registrations, limits FCM to mobile client and hides its token', async () => {
    const register = (
      platform: string,
      provider: string | undefined,
      jwtToken = token(),
    ) =>
      api()
        .post('/notifications/device-token')
        .auth(jwtToken, { type: 'bearer' })
        .send({
          platform,
          ...(provider ? { provider } : {}),
          token: 'fixture-push-token',
        });
    const legacy = await register('ios', undefined).expect(201);
    expect(legacy.body).toMatchObject({ token: 'fixture-push-token' });
    for (const platform of ['android', 'ios']) {
      const fcm = await register(platform, 'fcm').expect(201);
      expect(fcm.body).toEqual({ id: 6, userId: 1, platform, provider: 'fcm' });
    }
    await register('web', 'fcm').expect(400);
    await register('ios', 'unsupported').expect(400);
    await register('ios', 'fcm', token(2, 'cms')).expect(403);
  });
  it('describes both registration shapes and the event stream in OpenAPI', () => {
    const { paths } = SwaggerModule.createDocument(app, {
      info: { title: 'Fixture', version: '1.0' },
      openapi: '3.0.0',
    });
    expect(
      paths['/notifications/device-token'].post?.responses['201'],
    ).toMatchObject({
      content: {
        'application/json': {
          schema: {
            oneOf: [
              { $ref: '#/components/schemas/FcmDeviceRegistrationDto' },
              { $ref: '#/components/schemas/LegacyDeviceRegistrationDto' },
            ],
          },
        },
      },
    });
    expect(
      paths['/notifications/stream/{userId}'].get?.responses['200'],
    ).toMatchObject({
      content: { 'text/event-stream': { schema: { type: 'string' } } },
    });
  });
  it('revokes only the targeted SSE session and recovers a missed item from the list', async () => {
    const controller = app.get(NotificationController);
    const onFirstEnd = jest.fn();
    const onSecondEnd = jest.fn();
    const onSecondItem = jest.fn();
    const first = (
      await controller.streamNotifications(1, token(1, 'client', 'first'))
    ).subscribe({
      complete: onFirstEnd,
    });
    const second = (
      await controller.streamNotifications(1, token(1, 'client', 'second'))
    ).subscribe({
      complete: onSecondEnd,
      next: onSecondItem,
    });
    try {
      await new Promise<void>((resolve) => setImmediate(resolve));
      events.emit('session.revoked', { userId: 1, jti: 'first' });
      expect(onFirstEnd).toHaveBeenCalledTimes(1);
      expect(onSecondEnd).not.toHaveBeenCalled();
      events.emit('notification.1', item(8, 1));
      expect(onSecondItem).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ id: 8 }) }),
      );
      events.emit('session.revoked', { userId: 1 });
      expect(onSecondEnd).toHaveBeenCalledTimes(1);
      const reply = await api()
        .get('/notifications/me?includeUnreadCount=true')
        .auth(token(1, 'client', 'replacement'), { type: 'bearer' })
        .expect(200);
      expect(reply.body.items).toEqual([expect.objectContaining({ id: 8 })]);
    } finally {
      first.unsubscribe();
      second.unsubscribe();
    }
  });
  it('blocks data when logout happens between authorization and SSE subscription', async () => {
    const jti = 'revoked-before-subscription';
    const controller = app.get(NotificationController);
    const stream = await controller.streamNotifications(
      1,
      token(1, 'client', jti),
    );
    blacklist.add(jti);
    events.emit('session.revoked', { userId: 1, jti });
    const first = firstValueFrom(stream);
    events.emit('notification.1', item(8, 1));
    await expect(first).rejects.toThrow('Token has been revoked');
  });

  it('rejects expired credentials and closes a stream at its expiration', async () => {
    const expired = jwt.sign(
      { sub: 1, aud: 'client' },
      { jwtid: 'expired', expiresIn: -1 },
    );
    await api()
      .get('/notifications/stream/1')
      .query({ token: expired })
      .expect(401);
    const controller = app.get(NotificationController);
    jest.useFakeTimers();
    try {
      const short = jwt.sign(
        { sub: 1, aud: 'client' },
        { jwtid: 'short', expiresIn: 2 },
      );
      const completed = jest.fn();
      const source = await controller.streamNotifications(1, short);
      const subscription = source.subscribe({ complete: completed });
      jest.advanceTimersByTime(2100);
      expect(completed).toHaveBeenCalledTimes(1);
      subscription.unsubscribe();
    } finally {
      jest.useRealTimers();
    }
  });
  it('meets the REST and SSE timing targets in the local fixture', async () => {
    const jwtToken = token();
    const samples: number[] = [];
    for (let sample = 0; sample < 5; sample++) {
      const start = performance.now();
      await api()
        .get('/notifications/me?includeUnreadCount=true')
        .auth(jwtToken, { type: 'bearer' })
        .expect(200);
      samples.push(performance.now() - start);
    }
    const restMean =
      samples.reduce((sum, value) => sum + value, 0) / samples.length;
    expect(restMean).toBeLessThan(500);

    await app.listen(0, '127.0.0.1');
    const url = new URL('/notifications/stream/1', await app.getUrl());
    url.searchParams.set('token', jwtToken);
    const abort = new AbortController();
    const response = fetch(url, { signal: abort.signal });
    const timeout = setTimeout(() => abort.abort(), 2500);
    try {
      const stream = await response;
      expect(stream.status).toBe(200);
      const reader = stream.body?.getReader();
      if (!reader) throw new Error('Missing SSE stream');
      const started = performance.now();
      events.emit('notification.1', item(8, 1));
      const decoder = new TextDecoder();
      let received = '';
      while (!received.includes('"id":8')) {
        const chunk = await reader.read();
        if (chunk.done)
          throw new Error('SSE stream closed before the notification');
        received += decoder.decode(chunk.value, { stream: true });
      }
      const elapsed = performance.now() - started;
      expect(elapsed).toBeLessThan(1000);
      console.info(
        'UC-02 local fixture timing: REST mean %d ms (n=5), SSE %d ms (n=1)',
        Math.round(restMean),
        Math.round(elapsed),
      );
    } finally {
      clearTimeout(timeout);
      abort.abort();
    }
  });
});
