import { signQrTicketToken, verifyQrTicketToken } from './qr-ticket.util';

describe('qr-ticket.util (UC-05)', () => {
  const payload = {
    bookingId: 101,
    bookingCode: 'BK-QR-101',
    userId: 7,
    locationId: 42,
  };
  const secret = 'test-qr-secret-key';

  it('signs and verifies a valid STH1 ticket token', () => {
    const token = signQrTicketToken(payload, secret);
    expect(token.startsWith('STH1.')).toBe(true);
    expect(verifyQrTicketToken(token, secret)).toEqual(payload);
  });

  it('rejects tampered payload, tampered signature, wrong secret, and malformed tokens', () => {
    const token = signQrTicketToken(payload, secret);
    const [prefix, encoded, sig] = token.split('.');

    const tamperedPayload = Buffer.from(
      JSON.stringify({
        v: 1,
        bid: 999,
        code: 'BK-FAKE',
        uid: 7,
        lid: 42,
        iat: 1,
      }),
    ).toString('base64url');
    expect(
      verifyQrTicketToken(`${prefix}.${tamperedPayload}.${sig}`, secret),
    ).toBeNull();

    expect(
      verifyQrTicketToken(`${prefix}.${encoded}.${sig}x`, secret),
    ).toBeNull();
    expect(verifyQrTicketToken(token, 'other-secret')).toBeNull();
    expect(verifyQrTicketToken('STH-QR.BK-QR-101', secret)).toBeNull();
    expect(verifyQrTicketToken('', secret)).toBeNull();
  });
});
