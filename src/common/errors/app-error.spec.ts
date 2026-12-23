import {
  BadGatewayException,
  ConflictException,
  HttpException,
  NotFoundException,
} from '@nestjs/common';
import { appError } from './app-error';
import { ErrorCode, ERRORS } from './error-catalog';

const VIETNAMESE = /[à-ỹđ]/i;

describe('ERRORS', () => {
  it.each(Object.entries(ERRORS))('%s reads as Vietnamese', (code, entry) => {
    const [status, message] = entry;
    expect(code).toMatch(/^[A-Z]+(_[A-Z]+)+$/);
    expect(status).toBeGreaterThanOrEqual(400);
    expect(message).toMatch(VIETNAMESE);
  });

  it('says "xác thực" at sign-in only when the email is not verified', () => {
    // The mobile app offers its verify-email shortcut when it reads this.
    expect(ERRORS.AUTH_EMAIL_NOT_VERIFIED[1]).toContain('xác thực');
    for (const code of [
      'AUTH_INVALID_CREDENTIALS',
      'AUTH_ACCOUNT_BLOCKED',
      'AUTH_ACCOUNT_INACTIVE',
      'AUTH_SIGN_IN_FAILED',
      'AUTH_ADMIN_CMS_ONLY',
      'AUTH_CUSTOMER_NOT_IN_CMS',
      'COMMON_TOO_MANY_REQUESTS',
      'COMMON_INTERNAL',
    ] as const)
      expect(ERRORS[code][1]).not.toContain('xác thực');
  });
});

describe('appError', () => {
  it('builds the body around the code', () => {
    const error = appError('BOOKING_NOT_FOUND');
    expect(error).toBeInstanceOf(NotFoundException);
    expect(error.message).toBe('Không tìm thấy đơn đặt phòng');
    expect(error.getResponse()).toEqual({
      statusCode: 404,
      error: 'Not Found',
      code: 'BOOKING_NOT_FOUND',
      message: 'Không tìm thấy đơn đặt phòng',
    });
  });

  it('keeps the Nest class that callers branch on', () => {
    expect(appError('PAYMENT_LINK_CREATING')).toBeInstanceOf(ConflictException);
    expect(appError('PAYMENT_GATEWAY_UNREACHABLE')).toBeInstanceOf(
      BadGatewayException,
    );
    for (const code of Object.keys(ERRORS) as ErrorCode[]) {
      const error = (appError as (code: ErrorCode, p: object) => HttpException)(
        code,
        {},
      );
      expect(error).toBeInstanceOf(HttpException);
      expect(error.getStatus()).toBe(ERRORS[code][0]);
    }
  });

  it('fills every placeholder', () => {
    expect(
      appError('LOCATION_ROOMS_BELOW_BOOKED', { minimum: 3 }).message,
    ).toBe(
      'Không thể giảm số phòng xuống dưới 3 vì đang có 3 phòng được đặt cùng lúc',
    );
  });

  it('does not compile without the values a message needs', () => {
    // @ts-expect-error minHours is missing
    expect(() => appError('BOOKING_MIN_HOURS')).toThrow(TypeError);
  });

  it('keeps extra data in the body and the cause out of it', () => {
    const cause = new Error('driver detail');
    const error = appError('PAYMENT_WEBHOOK_FAILED', undefined, {
      extra: { processedAt: null },
      cause,
    });
    expect(error.getResponse()).toMatchObject({ processedAt: null });
    expect(error.cause).toBe(cause);
    expect(JSON.stringify(error.getResponse())).not.toContain('driver detail');
  });
});
