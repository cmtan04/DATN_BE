import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  InternalServerErrorException,
  NotFoundException,
  PayloadTooLargeException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { STATUS_CODES } from 'http';
import { ErrorCode, ERRORS } from './error-catalog';

type Placeholder<S> = S extends `${string}{${infer Name}}${infer Rest}`
  ? Name | Placeholder<Rest>
  : never;
type Params<C extends ErrorCode> = Placeholder<(typeof ERRORS)[C][1]>;

interface AppErrorOptions {
  /** Extra fields of the response body. */
  extra?: Record<string, unknown>;
  /** The original error. Never sent to the client. */
  cause?: unknown;
}

// Services tell errors apart by these classes, so each status keeps its own.
const BY_STATUS: Record<
  number,
  | (new (body: object, options: { cause?: unknown }) => HttpException)
  | undefined
> = {
  400: BadRequestException,
  401: UnauthorizedException,
  403: ForbiddenException,
  404: NotFoundException,
  409: ConflictException,
  413: PayloadTooLargeException,
  500: InternalServerErrorException,
  502: BadGatewayException,
  503: ServiceUnavailableException,
};

/** The only way to make an error for a client: pick or add a code in ERRORS. */
export function appError<C extends ErrorCode>(
  code: C,
  ...[params, options = {}]: [Params<C>] extends [never]
    ? [params?: undefined, options?: AppErrorOptions]
    : [params: Record<Params<C>, string | number>, options?: AppErrorOptions]
): HttpException {
  const [statusCode, template] = ERRORS[code];
  const message = template.replace(/\{(\w+)\}/g, (_, name: string) =>
    String((params as Record<string, string | number>)[name]),
  );
  const body = {
    statusCode,
    error: STATUS_CODES[statusCode],
    code,
    message,
    ...options.extra,
  };
  const { cause } = options;
  const Exception = BY_STATUS[statusCode];
  return Exception
    ? new Exception(body, { cause })
    : new HttpException(body, statusCode, { cause });
}
