import { createHmac, timingSafeEqual } from 'node:crypto';

export interface QrTicketPayload {
  bookingId: number;
  bookingCode: string;
  userId: number;
  locationId: number;
}

interface RawQrEnvelope {
  v: 1;
  bid: number;
  code: string;
  uid: number;
  lid: number;
  iat: number;
}

export const getQrTicketSecret = (): string =>
  process.env.QR_TICKET_SECRET ||
  process.env.JWT_ACCESS_SECRET ||
  'stayhub-qr-fallback';

export const signQrTicketToken = (
  payload: QrTicketPayload,
  secret: string = getQrTicketSecret(),
): string => {
  const envelope: RawQrEnvelope = {
    v: 1,
    bid: payload.bookingId,
    code: payload.bookingCode,
    uid: payload.userId,
    lid: payload.locationId,
    iat: Math.floor(Date.now() / 1000),
  };
  const encoded = Buffer.from(JSON.stringify(envelope), 'utf8').toString(
    'base64url',
  );
  const sig = createHmac('sha256', secret).update(encoded).digest('base64url');
  return `STH1.${encoded}.${sig}`;
};

export const verifyQrTicketToken = (
  token: string,
  secret: string = getQrTicketSecret(),
): QrTicketPayload | null => {
  if (typeof token !== 'string') return null;
  const parts = token.trim().split('.');
  if (parts.length !== 3 || parts[0] !== 'STH1' || !parts[1] || !parts[2]) {
    return null;
  }
  const [, encoded, sig] = parts;
  const expectedSig = createHmac('sha256', secret)
    .update(encoded)
    .digest('base64url');
  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8'),
    ) as Partial<RawQrEnvelope>;
    if (
      parsed.v !== 1 ||
      typeof parsed.bid !== 'number' ||
      !Number.isInteger(parsed.bid) ||
      parsed.bid < 1 ||
      typeof parsed.code !== 'string' ||
      parsed.code.trim().length === 0 ||
      typeof parsed.uid !== 'number' ||
      !Number.isInteger(parsed.uid) ||
      parsed.uid < 1 ||
      typeof parsed.lid !== 'number' ||
      !Number.isInteger(parsed.lid) ||
      parsed.lid < 1
    ) {
      return null;
    }
    return {
      bookingId: parsed.bid,
      bookingCode: parsed.code,
      userId: parsed.uid,
      locationId: parsed.lid,
    };
  } catch {
    return null;
  }
};
