jest.mock('@/utils/nanoID.util', () => ({ generateCode: () => 'MOCK' }));

import { type INestApplication, Logger, ValidationPipe } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Test } from '@nestjs/testing';
import { NEVER } from 'rxjs';
import request from 'supertest';
import { BookingController } from '@/controllers/booking.controller';
import { BookingProcessController } from '@/controllers/bookingProcess.controller';
import { BookingService } from '@/services/booking.service';
import { BookingProcessService } from '@/services/bookingProcess.service';
import { StreamAuthService } from '@/common/jwt/stream-auth.service';
import { BookingStatus, PaymentStatus } from '@/assets/enum/payment.enum';

describe('UC-04 mocked HTTP and SSE contract', () => {
  const holdExpiresAt = '2031-01-01T00:10:00.000Z';
  const bookings = {
    createBooking: jest.fn().mockResolvedValue({
      id: 7,
      totalAmount: 100000,
      depositAmount: 15000,
      holdExpiresAt,
    }),
    getUserBookings: jest.fn().mockResolvedValue({
      data: [],
      summary: { allCount: 2, pendingCount: 2 },
    }),
  };
  const transactions = {
    createCheckout: jest.fn().mockResolvedValue({
      paymentId: 11,
      depositAmount: 15000,
      qrCode: 'fixture',
      holdExpiresAt,
    }),
    cancelBooking: jest.fn().mockResolvedValue({
      bookingStatus: BookingStatus.CANCELLED,
      paymentStatus: PaymentStatus.PAID,
      refundPercentage: 0,
      refundAmount: 0,
      refundRequestId: null,
    }),
    handleWebhook: jest
      .fn()
      .mockResolvedValue({ message: 'Webhook already processed' }),
    getPaymentOwnerId: jest.fn().mockResolvedValue(5),
  };
  const streamAuth = {
    verifyStreamToken: jest
      .fn()
      .mockResolvedValue({ userId: 5, jti: 'mock-session' }),
    createRevocationSignal: jest.fn().mockReturnValue(NEVER),
  };
  const events = new EventEmitter2();
  let app: INestApplication;

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [BookingController, BookingProcessController],
      providers: [
        { provide: BookingService, useValue: bookings },
        { provide: BookingProcessService, useValue: transactions },
        { provide: StreamAuthService, useValue: streamAuth },
        { provide: EventEmitter2, useValue: events },
      ],
    }).compile();
    app = module.createNestApplication();
    app.useGlobalGuards({
      canActivate: (context) => {
        context.switchToHttp().getRequest<{ user: { id: number } }>().user = {
          id: 5,
        };
        return true;
      },
    });
    app.useGlobalPipes(
      new ValidationPipe({ transform: true, whitelist: true }),
    );
    await app.listen(0, '127.0.0.1');
  });

  afterAll(async () => {
    await app?.close();
  });

  it('accepts optional amount and note, enforcing the note length on creation and checkout', async () => {
    const body = {
      locationId: 1,
      roomNumber: 1,
      startDate: '2031-05-01',
      endDate: '2031-05-02',
      note: 'Quiet room',
    };
    const api = request(await app.getUrl());
    await api
      .post('/booking')
      .send(body)
      .expect(201)
      .expect(({ body: result }) => {
        expect(result).toMatchObject({
          id: 7,
          totalAmount: 100000,
          depositAmount: 15000,
          holdExpiresAt,
        });
      });
    await api
      .post('/booking')
      .send({ ...body, note: 'a'.repeat(2001) })
      .expect(400);
    await api
      .post('/transactions/checkout')
      .send({ bookingCode: 'BOOKING', note: 'a'.repeat(2001) })
      .expect(400);
    await api
      .post('/transactions/checkout')
      .send({ bookingCode: 'BOOKING' })
      .expect(201)
      .expect(({ body: result }) => {
        expect(result).toMatchObject({
          paymentId: 11,
          depositAmount: 15000,
          holdExpiresAt,
          qrCode: 'fixture',
        });
      });
  });

  it('acknowledges webhook duplicates with HTTP 200 and accepts cancellation without bank details', async () => {
    const api = request(await app.getUrl());
    await api
      .post('/transactions/webhook')
      .send({ desc: 'test' })
      .expect(200, { message: 'Webhook already processed' });
    await api
      .post('/transactions/cancel-booking')
      .send({ bookingCode: 'BOOKING' })
      .expect(201)
      .expect(({ body }) => {
        expect(body).toMatchObject({
          paymentStatus: PaymentStatus.PAID,
          refundPercentage: 0,
          refundRequestId: null,
        });
      });
  });

  it.each([0, 1])(
    'passes status %s as a numeric history filter',
    async (status) => {
      await request(await app.getUrl())
        .get('/booking/me')
        .query({ status })
        .expect(200);
      expect(bookings.getUserBookings).toHaveBeenLastCalledWith(
        5,
        expect.objectContaining({ status }),
      );
    },
  );

  it('ends the payment stream when the access token expires', async () => {
    streamAuth.verifyStreamToken.mockResolvedValueOnce({
      userId: 7,
      expiresAt: Date.now() + 300,
    });
    transactions.getPaymentOwnerId.mockResolvedValueOnce(7);
    const url = new URL('/transactions/stream', await app.getUrl());
    url.search = 'paymentId=11&token=mock';
    const response = await fetch(url, { signal: AbortSignal.timeout(3000) });
    await expect(response.text()).resolves.not.toContain('paymentStatus');
  });

  it('checks stream ownership and emits SSE without logging the raw token', async () => {
    const token = 'mock.jwt.value';
    const logs = [
      jest.spyOn(console, 'log'),
      jest.spyOn(console, 'debug'),
      jest.spyOn(Logger.prototype, 'log'),
      jest.spyOn(Logger.prototype, 'debug'),
      jest.spyOn(Logger.prototype, 'error'),
      jest.spyOn(Logger.prototype, 'warn'),
    ];
    const url = new URL('/transactions/stream', await app.getUrl());
    url.search = new URLSearchParams({ paymentId: '11', token }).toString();
    const controller = new AbortController();
    try {
      transactions.getPaymentOwnerId.mockResolvedValueOnce(6);
      await request(url.origin)
        .get(url.pathname + url.search)
        .expect(403);
      const response = await fetch(url, {
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]),
      });
      expect(response.headers.get('content-type')).toContain(
        'text/event-stream',
      );
      expect(streamAuth.verifyStreamToken).toHaveBeenCalledWith(
        token,
        'client',
      );
      const reader = response.body!.getReader();
      events.emit('payment.11', { paymentStatus: PaymentStatus.PAID });
      const decoder = new TextDecoder();
      let data = '';
      while (!data.includes('"paymentStatus":1')) {
        const chunk = await reader.read();
        if (chunk.done) break;
        data += decoder.decode(chunk.value, { stream: true });
      }
      expect(data).toContain('"paymentStatus":1');
      expect(
        JSON.stringify(logs.flatMap((log) => log.mock.calls)),
      ).not.toContain(token);
    } finally {
      controller.abort();
      logs.forEach((log) => log.mockRestore());
    }
  });
});
