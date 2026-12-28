import {
  BadGatewayException,
  BadRequestException,
  ForbiddenException,
  HttpException,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  BadRequestError,
  ConnectionError,
  ForbiddenError,
  NotFoundError,
  TooManyRequestError,
  UnauthorizedError,
} from '@payos/node';
import cloudinary from '@common/cloudinary/cloudinary.config';
import { FileUpload } from '@/assets/interface/cloudinay.interface';
import { CloudinaryService } from './cloudinary.service';
import { PayOSService } from './payos.service';

const RAW = 'raw provider text';
const caught = (run: () => unknown): Promise<HttpException> =>
  Promise.resolve()
    .then(run)
    .then(
      () => {
        throw new Error('It did not fail');
      },
      (error: HttpException) => error,
    );

beforeEach(() => jest.spyOn(Logger.prototype, 'error').mockImplementation());
afterEach(() => jest.restoreAllMocks());

describe('PayOSService', () => {
  const service = (settings: Record<string, string>) =>
    new PayOSService({
      get: (key: string) => settings[key],
    } as unknown as ConfigService);

  it.each([
    [BadRequestError, 400, 'PAYMENT_GATEWAY_REJECTED', BadRequestException],
    [
      UnauthorizedError,
      401,
      'PAYMENT_GATEWAY_UNAUTHORIZED',
      UnauthorizedException,
    ],
    [ForbiddenError, 403, 'PAYMENT_GATEWAY_FORBIDDEN', ForbiddenException],
    [NotFoundError, 404, 'PAYMENT_GATEWAY_NOT_FOUND', NotFoundException],
    [TooManyRequestError, 429, 'PAYMENT_GATEWAY_BUSY', HttpException],
    [ConnectionError, 502, 'PAYMENT_GATEWAY_UNREACHABLE', BadGatewayException],
    [Error, 500, 'PAYMENT_GATEWAY_FAILED', InternalServerErrorException],
  ])(
    'answers %p with %i and logs its text',
    async (Type, status, code, Thrown) => {
      const payos = service({
        PAYOS_CLIENT_ID: 'a',
        PAYOS_API_KEY: 'b',
        PAYOS_CHECKSUM_KEY: 'c',
      });
      const failure = Object.assign(
        Object.create(Type.prototype as object) as Error,
        { message: RAW },
      );
      const client = payos as unknown as {
        payos: { webhooks: { verify: jest.Mock } };
      };
      client.payos.webhooks.verify = jest.fn().mockRejectedValue(failure);

      const error = await caught(() => payos.verifyWebhook({} as never));
      // Closing a payment link tells these classes apart.
      expect(error).toBeInstanceOf(Thrown);
      expect(error.getStatus()).toBe(status);
      expect(error.getResponse()).toMatchObject({ code });
      expect(JSON.stringify(error.getResponse())).not.toContain(RAW);
      expect(jest.mocked(Logger.prototype.error).mock.calls[0][0]).toContain(
        RAW,
      );
    },
  );

  it('does not name a missing setting', async () => {
    const error = await caught(() => service({}));
    expect(JSON.stringify(error.getResponse())).not.toContain('PAYOS');
    expect(jest.mocked(Logger.prototype.error).mock.calls[0][0]).toContain(
      'PAYOS_API_KEY',
    );
  });
});

describe('CloudinaryService', () => {
  const image = {
    buffer: Buffer.from('x'),
    mimetype: 'image/png',
    size: 1,
    fieldname: 'file',
  } as FileUpload;

  it('keeps the text of a failed upload as the cause only', async () => {
    jest
      .spyOn(cloudinary.uploader, 'upload_stream')
      .mockImplementation((_options: unknown, done?: unknown) => {
        (done as (error: object) => void)({ message: RAW });
        return { end: jest.fn() } as never;
      });
    const error = await caught(() =>
      new CloudinaryService().uploadImage(image),
    );
    expect(error.getResponse()).toMatchObject({
      statusCode: 500,
      code: 'UPLOAD_FAILED',
    });
    expect(JSON.stringify(error.getResponse())).not.toContain(RAW);
    expect((error.cause as Error).message).toBe(RAW);
  });

  it('does not name a missing setting', async () => {
    const saved = process.env.CLOUDINARY_CLOUD_NAME;
    delete process.env.CLOUDINARY_CLOUD_NAME;
    try {
      const error = await caught(() =>
        new CloudinaryService().createUploadSignature({
          resourceType: 'image',
          purpose: 'general',
        }),
      );
      expect(JSON.stringify(error.getResponse())).not.toContain('CLOUDINARY');
      expect((error.cause as Error).message).toContain('CLOUDINARY_CLOUD_NAME');
    } finally {
      if (saved !== undefined) process.env.CLOUDINARY_CLOUD_NAME = saved;
    }
  });
});
