import { execFileSync } from 'node:child_process';
import * as path from 'node:path';

const describeLive = process.env.LIVE_E2E === '1' ? describe : describe.skip;

const BASE_URL = process.env.LIVE_BE_URL || 'http://localhost:8089';
const HELPER_PATH = path.resolve(__dirname, 'live-db-helper.cjs');

function runDbHelper(...args: string[]): string {
  return execFileSync('node', [HELPER_PATH, ...args], {
    encoding: 'utf8',
  }).trim();
}

async function apiJson<T = unknown>(
  endpoint: string,
  options: RequestInit & { token?: string } = {},
): Promise<{ status: number; data: T }> {
  const { token, headers, ...rest } = options;
  const res = await fetch(`${BASE_URL}${endpoint}`, {
    ...rest,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(headers || {}),
    },
  });
  const text = await res.text();
  let data = {} as T;
  if (text) {
    try {
      data = JSON.parse(text) as T;
    } catch {
      data = { raw: text } as unknown as T;
    }
  }
  return { status: res.status, data };
}

describeLive('UC-01 Live Full-Stack BE + MySQL E2E', () => {
  jest.setTimeout(60000);

  const ts = Date.now();
  const prefix = `e2e-uc01-be-${ts}-`;
  const custEmail = `${prefix}cust@example.com`;
  const adminEmail = `${prefix}admin@example.com`;
  const guestOwnerEmail = `${prefix}owner@example.com`;
  const initPass = 'Pass1234!';
  const changedPass = 'NewPass567!';
  const resetPass = 'ResetPass890!';

  afterAll(() => {
    runDbHelper('cleanup', prefix);
  });

  it('executes full UC-01.1..UC-01.7 lifecycle against live NestJS & MySQL', async () => {
    // 1. Seed temporary Admin
    runDbHelper('seed-user', adminEmail, initPass, '0', '1');

    // UC-01.6 Sign-Up + Email Verification (REG OTP)
    const signUpRes = await apiJson('/auth/sign-up', {
      method: 'POST',
      body: JSON.stringify({
        fullName: 'Live BE Customer',
        email: custEmail,
        phoneNumber: '0912345678',
        password: initPass,
      }),
    });
    expect(signUpRes.status).toBe(201);

    const regOtp = runDbHelper('get-otp', custEmail, 'REG');
    expect(regOtp).toMatch(/^\d{6}$/);

    // Verify email blocked before OTP check? Try sign-in before verify -> 401
    const unverifiedSignIn = await apiJson('/auth/sign-in', {
      method: 'POST',
      body: JSON.stringify({
        email: custEmail,
        password: initPass,
        audience: 'client',
      }),
    });
    expect(unverifiedSignIn.status).toBe(401);

    const verifyEmailRes = await apiJson('/auth/verify-email', {
      method: 'POST',
      body: JSON.stringify({ email: custEmail, otp: regOtp }),
    });
    expect(verifyEmailRes.status).toBe(200);

    // UC-01.1 Cross-portal audience enforcement & login + GET /users/me + refresh
    const adminOnClient = await apiJson('/auth/sign-in', {
      method: 'POST',
      body: JSON.stringify({
        email: adminEmail,
        password: initPass,
        audience: 'client',
      }),
    });
    expect(adminOnClient.status).toBe(403);

    const custOnCms = await apiJson('/auth/sign-in', {
      method: 'POST',
      body: JSON.stringify({
        email: custEmail,
        password: initPass,
        audience: 'cms',
      }),
    });
    expect(custOnCms.status).toBe(403);

    const custSignIn = await apiJson<{
      accessToken: string;
      refreshToken: string;
    }>('/auth/sign-in', {
      method: 'POST',
      body: JSON.stringify({
        email: custEmail,
        password: initPass,
        audience: 'client',
      }),
    });
    expect(custSignIn.status).toBe(200);
    let accessToken = custSignIn.data.accessToken;
    let refreshToken = custSignIn.data.refreshToken;
    expect(accessToken).toBeTruthy();

    const meRes = await apiJson<{ email: string; userRole: number }>(
      '/users/me',
      { token: accessToken },
    );
    expect(meRes.status).toBe(200);
    expect(meRes.data.email).toBe(custEmail);
    expect(meRes.data.userRole).toBe(2);

    const refreshRes = await apiJson<{
      accessToken: string;
      refreshToken: string;
    }>('/auth/refresh-token', {
      method: 'POST',
      body: JSON.stringify({ refreshToken }),
    });
    expect(refreshRes.status).toBe(200);
    accessToken = refreshRes.data.accessToken;

    // UC-01.4 PATCH /users/me
    const patchRes = await apiJson<{
      profile: { fullName: string; phoneNumber: string };
    }>('/users/me', {
      method: 'PATCH',
      token: accessToken,
      body: JSON.stringify({
        fullName: 'Updated BE Name',
        phoneNumber: '+84987654321',
      }),
    });
    expect(patchRes.status).toBe(200);
    expect(patchRes.data.profile.fullName).toBe('Updated BE Name');

    // UC-01.3 Change Password
    const changePwRes = await apiJson('/users/me/change-password', {
      method: 'POST',
      token: accessToken,
      body: JSON.stringify({
        currentPassword: initPass,
        newPassword: changedPass,
        confirmPassword: changedPass,
      }),
    });
    expect(changePwRes.status).toBe(200);

    // Every session opened with the old password is gone, refresh token included
    const meAfterChange = await apiJson('/users/me', { token: accessToken });
    expect(meAfterChange.status).toBe(401);
    const refreshAfterChange = await apiJson('/auth/refresh-token', {
      method: 'POST',
      body: JSON.stringify({ refreshToken }),
    });
    expect(refreshAfterChange.status).toBe(401);
    const signInAgain = await apiJson<{
      accessToken: string;
      refreshToken: string;
    }>('/auth/sign-in', {
      method: 'POST',
      body: JSON.stringify({
        email: custEmail,
        password: changedPass,
        audience: 'client',
      }),
    });
    expect(signInAgain.status).toBe(200);
    ({ accessToken, refreshToken } = signInAgain.data);

    // UC-01.7 Path A Customer Owner Request (no OTP required for authenticated customer)
    const ownerReqRes = await apiJson<{ ownerRequestStatus: number }>(
      '/users/me/owner-request',
      {
        method: 'POST',
        token: accessToken,
        body: JSON.stringify({
          businessName: 'Live Villa Da Lat',
          businessAddress: '10 Tran Hung Dao',
          identityDocUrl: 'https://cdn.example.com/id.png',
          description: 'Homestay test live',
        }),
      },
    );
    expect(ownerReqRes.status).toBe(201);
    expect(ownerReqRes.data.ownerRequestStatus).toBe(1);

    // UC-01.2 Logout blacklists access token immediately
    const logoutRes = await apiJson('/auth/logout', {
      method: 'POST',
      token: accessToken,
      body: JSON.stringify({ refreshToken }),
    });
    expect(logoutRes.status).toBe(200);

    const meAfterLogout = await apiJson('/users/me', { token: accessToken });
    expect(meAfterLogout.status).toBe(401);

    // UC-01.5 Forgot Password (RESET OTP) -> Reset -> Login
    const sendReset = await apiJson('/otp/send', {
      method: 'POST',
      body: JSON.stringify({ email: custEmail, purpose: 'RESET' }),
    });
    expect(sendReset.status).toBe(200);
    const resetOtp = runDbHelper('get-otp', custEmail, 'RESET');

    const verifyReset = await apiJson<{ resetToken: string }>('/otp/verify', {
      method: 'POST',
      body: JSON.stringify({
        email: custEmail,
        otp: resetOtp,
        purpose: 'RESET',
      }),
    });
    expect(verifyReset.status).toBe(200);

    const resetPwRes = await apiJson('/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({
        resetToken: verifyReset.data.resetToken,
        password: resetPass,
      }),
    });
    expect(resetPwRes.status).toBe(200);

    const loginAfterReset = await apiJson('/auth/sign-in', {
      method: 'POST',
      body: JSON.stringify({
        email: custEmail,
        password: resetPass,
        audience: 'client',
      }),
    });
    expect(loginAfterReset.status).toBe(200);

    // Parallel guesses against owner-register, whose transaction rolls back on
    // a wrong code, must still use up the attempts.
    const guessEmail = `${prefix}guess@example.com`;
    const sendGuess = await apiJson('/otp/send', {
      method: 'POST',
      body: JSON.stringify({ email: guessEmail, purpose: 'OWN' }),
    });
    expect(sendGuess.status).toBe(200);
    const guessOtp = runDbHelper('get-otp', guessEmail, 'OWN');
    const fromIp = (n: number) => ({ 'X-Forwarded-For': `198.51.100.${n}` });
    const registerWith = (otp: string, ip = 100) =>
      apiJson<{ message: string }>('/auth/owner-register', {
        method: 'POST',
        headers: fromIp(ip),
        body: JSON.stringify({
          fullName: 'Guess',
          email: guessEmail,
          phoneNumber: '0909888776',
          password: initPass,
          businessName: 'Guess Stay',
          businessAddress: '1 Test',
          otp,
        }),
      });
    const guesses = await Promise.all(
      Array.from({ length: 12 }, (_, i) => registerWith('000000', i)),
    );
    expect(
      guesses.filter(({ data }) => data.message.includes('quá nhiều lần')),
    ).toHaveLength(7);
    expect((await registerWith(guessOtp)).status).toBe(400);

    // Parallel sends cannot exceed five codes per hour.
    const sends = await Promise.all(
      Array.from({ length: 12 }, (_, i) =>
        apiJson('/otp/send', {
          method: 'POST',
          headers: fromIp(i),
          body: JSON.stringify({
            email: `${prefix}burst@example.com`,
            purpose: 'OWN',
          }),
        }),
      ),
    );
    expect(
      sends.filter(({ status }) => status === 200).length,
    ).toBeLessThanOrEqual(5);
    expect(sends.some(({ status }) => status === 429)).toBe(true);

    // One IP gets ten sign-in attempts a minute; other IPs are unaffected.
    const signInFrom = (ip: number) =>
      apiJson('/auth/sign-in', {
        method: 'POST',
        headers: fromIp(ip),
        body: JSON.stringify({ email: adminEmail, password: 'Wrong1234' }),
      });
    const attempts: number[] = [];
    for (let i = 0; i < 11; i++) attempts.push((await signInFrom(200)).status);
    expect(attempts).toEqual([...Array<number>(10).fill(401), 429]);
    expect((await signInFrom(201)).status).toBe(401);

    // UC-01.7 Path B Guest Owner Register (OWN OTP)
    const sendOwnB = await apiJson('/otp/send', {
      method: 'POST',
      body: JSON.stringify({ email: guestOwnerEmail, purpose: 'OWN' }),
    });
    expect(sendOwnB.status).toBe(200);
    const ownOtpB = runDbHelper('get-otp', guestOwnerEmail, 'OWN');

    const verifyOwnB = await apiJson<{ resetToken: string }>('/otp/verify', {
      method: 'POST',
      body: JSON.stringify({
        email: guestOwnerEmail,
        otp: ownOtpB,
        purpose: 'OWN',
      }),
    });
    expect(verifyOwnB.status).toBe(200);

    const ownerRegRes = await apiJson<{
      applicationId: number;
      ownerRequestStatus: number;
    }>('/auth/owner-register', {
      method: 'POST',
      body: JSON.stringify({
        fullName: 'Guest Owner Live',
        email: guestOwnerEmail,
        phoneNumber: '0909888777',
        password: initPass,
        businessName: 'Hoi An Live Stay',
        businessAddress: '22 Bach Dang',
        verificationToken: verifyOwnB.data.resetToken,
      }),
    });
    expect(ownerRegRes.status).toBe(201);
    expect(ownerRegRes.data.applicationId).toBeGreaterThan(0);
    expect(ownerRegRes.data.ownerRequestStatus).toBe(1);
  });
});
