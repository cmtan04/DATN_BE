jest.mock('nanoid', () => ({
  customAlphabet: () => () => 'TESTCODE01',
}));
jest.mock('typeorm-transactional', () => ({
  IsolationLevel: { READ_COMMITTED: 'READ COMMITTED' },
  Transactional: () => () => undefined,
}));

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { EventEmitter2, EventEmitterModule } from '@nestjs/event-emitter';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import * as http from 'node:http';
import request from 'supertest';
import {
  OtpPurpose,
  OwnerApplicationStatus,
  OwnerRequestStatus,
  UserRole,
  UserStatus,
} from '@/assets/enum/user.enum';
import { RolesGuard } from '@/common/guards/role.guard';
import { JwtAuthGuard } from '@/common/jwt/jwt.guard';
import { JwtStrategy } from '@/common/jwt/jwt.strategy';
import { StreamAuthService } from '@/common/jwt/stream-auth.service';
import { LocationController as OwnerLocationController } from '@/controllers/owner/location.controller';
import { OwnerController as AdminOwnerController } from '@/controllers/admin/owner.controller';
import { AuthController } from '@/controllers/auth.controller';
import { BookingProcessController } from '@/controllers/bookingProcess.controller';
import { NotificationController } from '@/controllers/notification.controller';
import { OtpController } from '@/controllers/OTP.controller';
import { UserController } from '@/controllers/user.controller';
import { TBOTP } from '@/entities/otp.entity';
import { TBNotification } from '@/entities/notifications.entity';
import { TBTokenBlacklist } from '@/entities/token_blacklist.entity';
import { TBOwnerApplication } from '@/entities/user/owner_application.entity';
import { TBUserDefault } from '@/entities/user/user_default.entity';
import { TBUserProfile } from '@/entities/user/user_profile.entity';
import { TBUserDeviceToken } from '@/entities/user_device_token.entity';
import { AuthRepository } from '@/repositories/auth.repository';
import { AccountUnlockService } from '@/services/account-unlock.service';
import { NotificationRepository } from '@/repositories/notification.repository';
import { OtpRepository } from '@/repositories/otp.repository';
import { OwnerApplicationRepository } from '@/repositories/owner-application.repository';
import { UserRepository } from '@/repositories/user.repository';
import { OwnerService as AdminOwnerService } from '@/services/admin/owner.service';
import { OwnerRevocationService } from '@/services/admin/owner-revocation.service';
import { AuthService } from '@/services/auth.service';
import { BookingProcessService } from '@/services/bookingProcess.service';
import { MailService } from '@/services/mail.service';
import { NotificationService } from '@/services/notification.service';
import { NotificationWriter } from '@/services/notification-writer.service';
import { NotificationType } from '@/assets/enum/notification.enum';
import { OtpService } from '@/services/OTP.service';
import { LocationService as OwnerLocationService } from '@/services/owner/location.service';
import { UserService } from '@/services/user.service';

interface SentMail {
  to: string;
  subject: string;
  html: string;
  otp?: string;
}

describe('UC-01 Account Management E2E (HTTP + SSE)', () => {
  let app: INestApplication;
  let eventEmitter: EventEmitter2;
  let users: TBUserDefault[];
  let profiles: TBUserProfile[];
  let otps: TBOTP[];
  let blacklist: TBTokenBlacklist[];
  let ownerApps: TBOwnerApplication[];
  let notifications: TBNotification[];
  let sentMails: SentMail[];
  let nextIds: Record<string, number>;
  let paymentOwners: Map<number, number>;

  const resetStores = () => {
    users = [];
    profiles = [];
    otps = [];
    blacklist = [];
    ownerApps = [];
    notifications = [];
    sentMails = [];
    nextIds = {
      user: 1,
      profile: 1,
      otp: 1,
      blacklist: 1,
      ownerApp: 1,
      notification: 1,
    };
    paymentOwners = new Map([[9001, 1]]);
  };

  // Mirrors TypeORM's raw SQL values such as () => 'attempts + 1'.
  const applyUpdate = (row: object, partial: object) => {
    const target = row as Record<string, unknown>;
    for (const [key, value] of Object.entries(partial))
      target[key] =
        typeof value === 'function' ? Number(target[key] ?? 0) + 1 : value;
  };

  const matchCondition = (
    row: Record<string, unknown>,
    where: Record<string, unknown>,
  ) =>
    Object.entries(where).every(([k, v]) => {
      if (
        v &&
        typeof v === 'object' &&
        '_type' in v &&
        v._type === 'moreThan'
      ) {
        const val = row[k];
        return (
          val instanceof Date &&
          '_value' in v &&
          v._value instanceof Date &&
          val.getTime() > v._value.getTime()
        );
      }
      if (v && typeof v === 'object' && '_type' in v && v._type === 'lessThan')
        return '_value' in v && Number(row[k] ?? 0) < Number(v._value);
      return row[k] === v;
    });

  beforeAll(async () => {
    process.env.JWT_ACCESS_SECRET = 'e2e-access-secret';
    process.env.JWT_REFRESH_SECRET = 'e2e-refresh-secret';
    resetStores();

    const userRepoFake = {
      find: jest.fn(async (opts?: { where?: Record<string, unknown> }) => {
        if (!opts?.where) return [...users];
        return users.filter((u) => matchCondition(u as never, opts.where!));
      }),
      findOne: jest.fn(async (opts: { where: Record<string, unknown> }) => {
        return (
          users.find((u) => matchCondition(u as never, opts.where)) ?? null
        );
      }),
      create: jest.fn((data: Partial<TBUserDefault>) => ({ ...data })),
      save: jest.fn(async (entity: Partial<TBUserDefault>) => {
        const row = {
          id: nextIds.user++,
          createdAt: new Date(),
          updatedAt: new Date(),
          ...entity,
        } as TBUserDefault;
        users.push(row);
        return row;
      }),
      update: jest.fn(
        async (
          criteria: number | Record<string, unknown>,
          partial: Partial<TBUserDefault>,
        ) => {
          const where =
            typeof criteria === 'number' ? { id: criteria } : criteria;
          users.forEach((u) => {
            if (matchCondition(u as never, where)) {
              applyUpdate(u, { ...partial, updatedAt: new Date() });
            }
          });
        },
      ),
      query: jest.fn().mockResolvedValue([{ '1': 1 }]),
    };

    const profileRepoFake = {
      findOne: jest.fn(async (opts: { where: Record<string, unknown> }) => {
        return (
          profiles.find((p) => matchCondition(p as never, opts.where)) ?? null
        );
      }),
      create: jest.fn((data: Partial<TBUserProfile>) => ({ ...data })),
      save: jest.fn(async (entity: Partial<TBUserProfile>) => {
        const row = {
          id: nextIds.profile++,
          createdAt: new Date(),
          updatedAt: new Date(),
          ...entity,
        } as TBUserProfile;
        profiles.push(row);
        return row;
      }),
      update: jest.fn(
        async (
          criteria: number | Record<string, unknown>,
          partial: Partial<TBUserProfile>,
        ) => {
          const where =
            typeof criteria === 'number' ? { id: criteria } : criteria;
          profiles.forEach((p) => {
            if (matchCondition(p as never, where)) {
              Object.assign(p, partial, { updatedAt: new Date() });
            }
          });
        },
      ),
    };

    const otpRepoFake = {
      create: jest.fn((data: Partial<TBOTP>) => ({ ...data })),
      save: jest.fn(async (entity: Partial<TBOTP>) => {
        const row = {
          id: nextIds.otp++,
          createdAt: new Date(),
          ...entity,
        } as TBOTP;
        otps.push(row);
        return row;
      }),
      findOne: jest.fn(
        async (opts: {
          where: Record<string, unknown>;
          order?: { id?: 'ASC' | 'DESC' };
        }) => {
          const matches = otps.filter((o) =>
            matchCondition(o as never, opts.where),
          );
          if (opts.order?.id === 'DESC') {
            matches.sort((a, b) => b.id - a.id);
          }
          return matches[0] ?? null;
        },
      ),
      update: jest.fn(
        async (criteria: Record<string, unknown>, partial: Partial<TBOTP>) => {
          const matched = otps.filter((o) =>
            matchCondition(o as never, criteria),
          );
          matched.forEach((o) => applyUpdate(o, partial));
          return { affected: matched.length };
        },
      ),
      delete: jest.fn(async (criteria: Record<string, unknown>) => {
        otps = otps.filter((o) => !matchCondition(o as never, criteria));
      }),
    };

    Object.assign(otpRepoFake, {
      count: jest.fn(
        async (opts: { where: Record<string, unknown> }) =>
          otps.filter((o) => matchCondition(o as never, opts.where)).length,
      ),
    });

    const blacklistRepoFake = {
      exists: jest.fn(async (opts: { where: { jti: string } }) =>
        blacklist.some((b) => b.jti === opts.where.jti),
      ),
      count: jest.fn(
        async (opts: { where: { jti: string } }) =>
          blacklist.filter((b) => b.jti === opts.where.jti).length,
      ),
      delete: jest.fn(async () => ({ affected: 0 })),
      createQueryBuilder: jest.fn(() => ({
        insert: () => ({
          into: () => ({
            values: (val: Partial<TBTokenBlacklist>) => ({
              orIgnore: () => ({
                execute: async () => {
                  if (!blacklist.some((b) => b.jti === val.jti)) {
                    blacklist.push({
                      id: nextIds.blacklist++,
                      createdAt: new Date(),
                      ...val,
                    } as TBTokenBlacklist);
                  }
                },
              }),
            }),
          }),
        }),
      })),
    };

    const ownerAppRepoFake = {
      findOne: jest.fn(
        async (opts: {
          where: Record<string, unknown> | Record<string, unknown>[];
        }) => {
          const list = Array.isArray(opts.where) ? opts.where : [opts.where];
          return (
            ownerApps.find((a) =>
              list.some((w) => matchCondition(a as never, w)),
            ) ?? null
          );
        },
      ),
      create: jest.fn((data: Partial<TBOwnerApplication>) => ({ ...data })),
      save: jest.fn(async (entity: Partial<TBOwnerApplication>) => {
        const row = {
          id: nextIds.ownerApp++,
          createdAt: new Date(),
          updatedAt: new Date(),
          ...entity,
        } as TBOwnerApplication;
        ownerApps.push(row);
        return row;
      }),
    };

    const notificationRepoFake = {
      createMany: jest.fn(async (items: Array<Partial<TBNotification>>) =>
        items.map((item) => {
          const row = {
            id: nextIds.notification++,
            userId: item.userId ?? 0,
            title: item.title ?? '',
            message: item.message ?? '',
            isRead: false,
            createdAt: new Date(),
          } as TBNotification;
          notifications.push(row);
          return row;
        }),
      ),
      findByUserId: jest.fn(async (userId: number) =>
        notifications.filter((n) => n.userId === userId),
      ),
    };

    const mailServiceFake = {
      sendMail: jest.fn(async (to: string, subject: string, html: string) => {
        const match = html.match(/<span[^>]*>\s*(\d{6})\s*<\/span>/);
        sentMails.push({ to, subject, html, otp: match?.[1] });
      }),
    };

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        EventEmitterModule.forRoot(),
        PassportModule,
        JwtModule.registerAsync({
          imports: [ConfigModule],
          inject: [ConfigService],
          useFactory: (cs: ConfigService) => ({
            secret: cs.getOrThrow<string>('JWT_ACCESS_SECRET'),
            signOptions: { expiresIn: '1d' },
          }),
        }),
      ],
      controllers: [
        AuthController,
        OtpController,
        UserController,
        NotificationController,
        BookingProcessController,
        OwnerLocationController,
        AdminOwnerController,
      ],
      providers: [
        AuthService,
        AuthRepository,
        OtpService,
        OtpRepository,
        UserService,
        UserRepository,
        OwnerApplicationRepository,
        NotificationService,
        JwtStrategy,
        StreamAuthService,
        { provide: APP_GUARD, useClass: JwtAuthGuard },
        { provide: APP_GUARD, useClass: RolesGuard },
        { provide: getRepositoryToken(TBUserDefault), useValue: userRepoFake },
        {
          provide: getRepositoryToken(TBUserProfile),
          useValue: profileRepoFake,
        },
        { provide: getRepositoryToken(TBOTP), useValue: otpRepoFake },
        {
          provide: getRepositoryToken(TBTokenBlacklist),
          useValue: blacklistRepoFake,
        },
        {
          provide: getRepositoryToken(TBOwnerApplication),
          useValue: ownerAppRepoFake,
        },
        { provide: getRepositoryToken(TBNotification), useValue: {} },
        { provide: getRepositoryToken(TBUserDeviceToken), useValue: {} },
        { provide: NotificationRepository, useValue: notificationRepoFake },
        {
          provide: AccountUnlockService,
          useValue: { describeLock: () => Promise.resolve(null) },
        },
        {
          provide: NotificationWriter,
          useValue: {
            stageOwnerApplication: async (id: number) => {
              await notificationRepoFake.createMany(
                users
                  .filter((u) => u.userRole === Number(UserRole.ADMIN))
                  .map((u) => ({
                    userId: u.id,
                    title: 'Yêu cầu đăng ký Chủ cơ sở mới',
                    message: 'Hồ sơ đang chờ duyệt.',
                    type: NotificationType.OWNER_APPLICATION_SUBMITTED,
                    eventKey: 'owner-application:' + id + ':submitted',
                  })),
              );
            },
          },
        },
        { provide: MailService, useValue: mailServiceFake },
        {
          provide: OwnerLocationService,
          useValue: {
            getOwnerLocations: jest.fn().mockResolvedValue({ data: [] }),
          },
        },
        {
          provide: OwnerRevocationService,
          useValue: {},
        },
        {
          provide: AdminOwnerService,
          useValue: {
            getOwners: jest.fn().mockResolvedValue({ data: [] }),
          },
        },
        {
          provide: BookingProcessService,
          useValue: {
            getPaymentOwnerId: jest.fn(
              async (id: number) => paymentOwners.get(id) ?? null,
            ),
          },
        },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    eventEmitter = moduleRef.get(EventEmitter2);
    app.useGlobalPipes(
      new ValidationPipe({ transform: true, whitelist: true }),
    );
    await app.init();
    await app.listen(0);
  });

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(() => {
    resetStores();
  });

  const registerAndVerifyCustomer = async (
    email: string,
    password = 'Password1',
    fullName = 'Khach Hang',
  ) => {
    await request(app.getHttpServer())
      .post('/auth/sign-up')
      .send({
        email,
        password,
        fullName,
        phoneNumber: '0912345678',
      })
      .expect(201);

    const otp = sentMails.find((m) => m.to === email)?.otp;
    expect(otp).toMatch(/^\d{6}$/);

    await request(app.getHttpServer())
      .post('/auth/verify-email')
      .send({ email, otp })
      .expect(200);
  };

  it('UC-01.6: creates unverified account, blocks pre-OTP login, verifies REG OTP, and rejects duplicate email', async () => {
    const t0 = Date.now();
    await request(app.getHttpServer())
      .post('/auth/sign-up')
      .send({
        email: 'cust1@test.com',
        password: 'Password1',
        fullName: 'Customer One',
        phoneNumber: '0912345678',
      })
      .expect(201);
    expect(Date.now() - t0).toBeLessThan(500);

    // Pre-OTP login rejected (UC-01.1 Alt 3a)
    const preOtpLogin = await request(app.getHttpServer())
      .post('/auth/sign-in')
      .send({ email: 'cust1@test.com', password: 'Password1' })
      .expect(401);
    expect(preOtpLogin.body.message).toMatch(/chưa được xác thực/);

    const regOtp = sentMails[0].otp!;
    // Wrong OTP rejected (UC-01.6 Alt 4a)
    await request(app.getHttpServer())
      .post('/auth/verify-email')
      .send({ email: 'cust1@test.com', otp: '000000' })
      .expect(400);

    // Valid OTP verifies email
    await request(app.getHttpServer())
      .post('/auth/verify-email')
      .send({ email: 'cust1@test.com', otp: regOtp })
      .expect(200);

    // Duplicate sign-up rejected (UC-01.6 Alt 2a)
    await request(app.getHttpServer())
      .post('/auth/sign-up')
      .send({
        email: 'cust1@test.com',
        password: 'Password1',
        fullName: 'Customer One',
        phoneNumber: '0912345678',
      })
      .expect(409);

    // Sign-in succeeds after OTP verification
    const loginRes = await request(app.getHttpServer())
      .post('/auth/sign-in')
      .send({ email: 'cust1@test.com', password: 'Password1' })
      .expect(200);
    expect(loginRes.body.accessToken).toBeDefined();
    expect(loginRes.body.refreshToken).toBeDefined();
  });

  it('UC-01.1: enforces client vs cms audience isolation, blocks ADMIN/USER cross-platform, and preserves aud on refresh', async () => {
    await registerAndVerifyCustomer('owner1@test.com');
    await registerAndVerifyCustomer('cust2@test.com');
    await registerAndVerifyCustomer('admin1@test.com');

    users.find((u) => u.email === 'owner1@test.com')!.userRole = UserRole.OWNER;
    users.find((u) => u.email === 'admin1@test.com')!.userRole = UserRole.ADMIN;

    // Admin blocked on client (omitted or explicit client)
    await request(app.getHttpServer())
      .post('/auth/sign-in')
      .send({ email: 'admin1@test.com', password: 'Password1' })
      .expect(403);

    // Customer blocked on cms
    await request(app.getHttpServer())
      .post('/auth/sign-in')
      .send({
        email: 'cust2@test.com',
        password: 'Password1',
        audience: 'cms',
      })
      .expect(403);

    // Owner on client cannot call /owner/location
    const ownerClientLogin = await request(app.getHttpServer())
      .post('/auth/sign-in')
      .send({ email: 'owner1@test.com', password: 'Password1' })
      .expect(200);
    await request(app.getHttpServer())
      .get('/owner/location?page=1&limit=10')
      .set('Authorization', `Bearer ${ownerClientLogin.body.accessToken}`)
      .expect(403);

    // Owner on cms succeeds and refresh preserves cms aud
    const ownerCmsLogin = await request(app.getHttpServer())
      .post('/auth/sign-in')
      .send({
        email: 'owner1@test.com',
        password: 'Password1',
        audience: 'cms',
      })
      .expect(200);
    await request(app.getHttpServer())
      .get('/owner/location?page=1&limit=10')
      .set('Authorization', `Bearer ${ownerCmsLogin.body.accessToken}`)
      .expect(200);

    const refreshRes = await request(app.getHttpServer())
      .post('/auth/refresh-token')
      .send({ refreshToken: ownerCmsLogin.body.refreshToken })
      .expect(200);
    await request(app.getHttpServer())
      .get('/owner/location?page=1&limit=10')
      .set('Authorization', `Bearer ${refreshRes.body.accessToken}`)
      .expect(200);

    // Blocked user rejected with distinct message
    users.find((u) => u.email === 'cust2@test.com')!.status =
      UserStatus.BLOCKED;
    const blockedRes = await request(app.getHttpServer())
      .post('/auth/sign-in')
      .send({ email: 'cust2@test.com', password: 'Password1' })
      .expect(401);
    expect(blockedRes.body.message).toMatch(/bị khóa/);
  });

  it('UC-01.2: logout revokes REST, refresh, and live SSE streams idempotently and enforces SSE ownership', async () => {
    await registerAndVerifyCustomer('sse-user@test.com');
    const login = await request(app.getHttpServer())
      .post('/auth/sign-in')
      .send({ email: 'sse-user@test.com', password: 'Password1' })
      .expect(200);

    const { accessToken, refreshToken } = login.body;
    const userId = users[0].id;
    paymentOwners.set(9001, userId);
    paymentOwners.set(9002, userId + 1);

    // Payment SSE rejects another user's payment (IDOR check)
    await request(app.getHttpServer())
      .get(`/transactions/stream?paymentId=9002&token=${accessToken}`)
      .expect(403);

    // Open live notification SSE stream, receive an event, and verify immediate termination on logout
    const address = app.getHttpServer().address() as { port: number };
    const streamClosed = await new Promise<boolean>((resolve, reject) => {
      let logoutTriggered = false;
      const req = http.get(
        `http://127.0.0.1:${address.port}/notifications/stream/${userId}?token=${accessToken}`,
        (res) => {
          expect(res.statusCode).toBe(200);
          res.on('data', () => {
            if (logoutTriggered) return;
            logoutTriggered = true;
            void request(app.getHttpServer())
              .post('/auth/logout')
              .set('Authorization', `Bearer ${accessToken}`)
              .send({ refreshToken })
              .expect(200)
              .catch(reject);
          });
          res.on('end', () => resolve(true));
          res.on('close', () => resolve(true));
        },
      );
      req.on('error', reject);
      setTimeout(() => {
        eventEmitter.emit(`notification.${userId}`, { title: 'hello-sse' });
      }, 50);
    });
    expect(streamClosed).toBe(true);

    // Repeat logout is idempotent (200)
    await request(app.getHttpServer())
      .post('/auth/logout')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ refreshToken })
      .expect(200);

    // Revoked token rejected across REST, refresh, and SSE handshake
    await request(app.getHttpServer())
      .get('/users/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(401);
    await request(app.getHttpServer())
      .post('/auth/refresh-token')
      .send({ refreshToken })
      .expect(401);
    await request(app.getHttpServer())
      .get(`/notifications/stream/${userId}?token=${accessToken}`)
      .expect(401);
  });

  it('UC-01.3 & UC-01.4: updates profile (fullName, phoneNumber, avatarUrl) and changes password with strength/match checks', async () => {
    await registerAndVerifyCustomer('prof@test.com');
    const login = await request(app.getHttpServer())
      .post('/auth/sign-in')
      .send({ email: 'prof@test.com', password: 'Password1' })
      .expect(200);
    const token = login.body.accessToken;

    // Invalid phone rejected
    await request(app.getHttpServer())
      .patch('/users/me')
      .set('Authorization', `Bearer ${token}`)
      .send({ phoneNumber: 'bad-phone' })
      .expect(400);

    const updated = await request(app.getHttpServer())
      .patch('/users/me')
      .set('Authorization', `Bearer ${token}`)
      .send({
        fullName: 'Updated Name',
        phoneNumber: '0987654321',
        avatarUrl: 'https://cdn.example.com/avatar.png',
      })
      .expect(200);
    expect(updated.body.profile).toEqual({
      fullName: 'Updated Name',
      phoneNumber: '0987654321',
      avatarUrl: 'https://cdn.example.com/avatar.png',
    });

    // Wrong current password rejected
    await request(app.getHttpServer())
      .post('/users/me/change-password')
      .set('Authorization', `Bearer ${token}`)
      .send({
        currentPassword: 'WrongPassword1',
        newPassword: 'NewPassword1',
        confirmPassword: 'NewPassword1',
      })
      .expect(400);

    // Mismatched confirmPassword rejected
    await request(app.getHttpServer())
      .post('/users/me/change-password')
      .set('Authorization', `Bearer ${token}`)
      .send({
        currentPassword: 'Password1',
        newPassword: 'NewPassword1',
        confirmPassword: 'MismatchPassword1',
      })
      .expect(400);

    // Valid password change succeeds and permits new login
    await request(app.getHttpServer())
      .post('/users/me/change-password')
      .set('Authorization', `Bearer ${token}`)
      .send({
        currentPassword: 'Password1',
        newPassword: 'NewPassword1',
        confirmPassword: 'NewPassword1',
      })
      .expect(200);

    await request(app.getHttpServer())
      .get('/users/me')
      .set('Authorization', `Bearer ${token}`)
      .expect(401);

    const relogin = await request(app.getHttpServer())
      .post('/auth/sign-in')
      .send({ email: 'prof@test.com', password: 'NewPassword1' })
      .expect(200);
    await request(app.getHttpServer())
      .get('/users/me')
      .set('Authorization', `Bearer ${relogin.body.accessToken}`)
      .expect(200);
  });

  it('UC-01.5: burns a RESET OTP after five wrong guesses and caps codes per hour', async () => {
    await registerAndVerifyCustomer('guess@test.com');
    sentMails = [];
    const send = () =>
      request(app.getHttpServer())
        .post('/otp/send')
        .send({ email: 'guess@test.com', purpose: OtpPurpose.RESET });
    const verify = (otp: string) =>
      request(app.getHttpServer())
        .post('/otp/verify')
        .send({ email: 'guess@test.com', otp, purpose: OtpPurpose.RESET });

    await send().expect(200);
    for (let i = 0; i < 5; i++) await verify('000000').expect(400);
    await verify(sentMails[0].otp!).expect(400);

    for (let i = 0; i < 4; i++) await send().expect(200);
    await send().expect(429);
    await verify(sentMails[4].otp!).expect(200);
  });

  it('UC-01.5: rejects unregistered email on RESET OTP without mail dispatch and resets password cleanly', async () => {
    await request(app.getHttpServer())
      .post('/otp/send')
      .send({ email: 'unknown@test.com', purpose: OtpPurpose.RESET })
      .expect(404);
    expect(sentMails.length).toBe(0);

    await registerAndVerifyCustomer('forgot@test.com');
    sentMails = [];

    await request(app.getHttpServer())
      .post('/otp/send')
      .send({ email: 'forgot@test.com', purpose: OtpPurpose.RESET })
      .expect(200);
    const resetOtp = sentMails[0].otp!;

    const verifyRes = await request(app.getHttpServer())
      .post('/otp/verify')
      .send({
        email: 'forgot@test.com',
        otp: resetOtp,
        purpose: OtpPurpose.RESET,
      })
      .expect(200);
    expect(verifyRes.body.resetToken).toBeDefined();

    // Reuse OTP rejected
    await request(app.getHttpServer())
      .post('/otp/verify')
      .send({
        email: 'forgot@test.com',
        otp: resetOtp,
        purpose: OtpPurpose.RESET,
      })
      .expect(404);

    await request(app.getHttpServer())
      .post('/auth/reset-password')
      .send({
        resetToken: verifyRes.body.resetToken,
        password: 'Recovered1',
      })
      .expect(200);

    await request(app.getHttpServer())
      .post('/auth/sign-in')
      .send({ email: 'forgot@test.com', password: 'Recovered1' })
      .expect(200);
  });

  it('UC-01.7: supports both logged-in Customer upgrade and direct visitor owner registration with OWN OTP and Admin notification', async () => {
    // Seed an Admin user to receive notifications
    await registerAndVerifyCustomer('admin-notify@test.com');
    users.find((u) => u.email === 'admin-notify@test.com')!.userRole =
      UserRole.ADMIN;

    // Path A: Logged-in Customer upgrade (no OTP required)
    await registerAndVerifyCustomer('cust-up@test.com');
    const custLogin = await request(app.getHttpServer())
      .post('/auth/sign-in')
      .send({ email: 'cust-up@test.com', password: 'Password1' })
      .expect(200);

    const upgradeRes = await request(app.getHttpServer())
      .post('/users/me/owner-request')
      .set('Authorization', `Bearer ${custLogin.body.accessToken}`)
      .send({
        businessName: 'Homestay Pho Co',
        businessAddress: '10 Hang Bac, Ha Noi',
      })
      .expect(201);
    expect(upgradeRes.body.ownerRequestStatus).toBe(OwnerRequestStatus.PENDING);
    expect(ownerApps).toHaveLength(1);
    expect(ownerApps[0].status).toBe(OwnerApplicationStatus.PENDING);

    // Duplicate upgrade rejected
    await request(app.getHttpServer())
      .post('/users/me/owner-request')
      .set('Authorization', `Bearer ${custLogin.body.accessToken}`)
      .send({
        businessName: 'Homestay Pho Co',
        businessAddress: '10 Hang Bac, Ha Noi',
      })
      .expect(409);

    // Path B: Unauthenticated direct visitor registration with verificationToken
    sentMails = [];
    await request(app.getHttpServer())
      .post('/otp/send')
      .send({ email: 'direct-owner@test.com', purpose: OtpPurpose.OWN })
      .expect(200);
    const ownOtpB = sentMails[0].otp!;
    const verifiedB = await request(app.getHttpServer())
      .post('/otp/verify')
      .send({
        email: 'direct-owner@test.com',
        otp: ownOtpB,
        purpose: OtpPurpose.OWN,
      })
      .expect(200);

    const directRes = await request(app.getHttpServer())
      .post('/auth/owner-register')
      .send({
        fullName: 'Chu Moi',
        email: 'direct-owner@test.com',
        phoneNumber: '0912345678',
        password: 'Password1',
        businessName: 'Villa Tay Ho',
        businessAddress: '88 Xuan Dieu, Ha Noi',
        verificationToken: verifiedB.body.resetToken,
      })
      .expect(201);
    expect(directRes.body.ownerRequestStatus).toBe(OwnerRequestStatus.PENDING);
    expect(ownerApps).toHaveLength(2);
    expect(notifications.length).toBeGreaterThanOrEqual(2);
  });
});
