import { applyDecorators } from '@nestjs/common';
import { ERRORS } from './errors/error-catalog';
import { ApiResponse } from '@nestjs/swagger';
import { Throttle, ThrottlerModuleOptions } from '@nestjs/throttler';

// Counted per IP and per route.
// ponytail: in-memory counters, one backend instance only; use a Redis store when scaling out.
export const THROTTLER_OPTIONS: ThrottlerModuleOptions = {
  throttlers: [{ ttl: 60_000, limit: 300 }],
  errorMessage: ERRORS.COMMON_TOO_MANY_REQUESTS[1],
};

/** For routes that hold a whole file in memory. */
export const UploadThrottle = () =>
  applyDecorators(
    Throttle({ default: { ttl: 60_000, limit: 10 } }),
    ApiResponse({ status: 429, description: 'Too many requests' }),
  );

/** For routes that check a password or code, or send email. */
export const CredentialThrottle = () =>
  applyDecorators(
    Throttle({ default: { ttl: 60_000, limit: 10 } }),
    ApiResponse({ status: 429, description: 'Too many requests' }),
  );
