import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Repository } from 'typeorm';
import { JwtStrategy } from './jwt.strategy';
import { TBUserDefault } from '@/entities/user/user_default.entity';
import { TBTokenBlacklist } from '@/entities/token_blacklist.entity';
import { UserRole, UserStatus } from '@/assets/enum/user.enum';

describe('JwtStrategy', () => {
  let strategy: JwtStrategy;
  let userRepo: jest.Mocked<Repository<TBUserDefault>>;
  let blacklistRepo: jest.Mocked<Repository<TBTokenBlacklist>>;

  beforeEach(() => {
    const configService = {
      getOrThrow: jest.fn().mockReturnValue('test-access-secret'),
    } as unknown as ConfigService;

    userRepo = {
      findOne: jest.fn(),
    } as unknown as jest.Mocked<Repository<TBUserDefault>>;

    blacklistRepo = {
      exists: jest.fn(),
    } as unknown as jest.Mocked<Repository<TBTokenBlacklist>>;

    strategy = new JwtStrategy(configService, userRepo, blacklistRepo);
  });

  it('returns user with preserved aud when token is valid and not blacklisted', async () => {
    blacklistRepo.exists.mockResolvedValue(false);
    userRepo.findOne.mockResolvedValue({
      id: 10,
      email: 'owner@test.com',
      status: UserStatus.ACTIVE,
      userRole: UserRole.OWNER,
      isEmailVerified: true,
    } as TBUserDefault);

    const res = await strategy.validate({
      sub: 10,
      email: 'owner@test.com',
      status: UserStatus.ACTIVE,
      role: UserRole.OWNER,
      isEmailVerified: true,
      aud: 'cms',
      jti: 'jti-123',
    });

    expect(res).toEqual({
      id: 10,
      email: 'owner@test.com',
      status: UserStatus.ACTIVE,
      role: UserRole.OWNER,
      aud: 'cms',
      jti: 'jti-123',
    });
  });

  it('defaults omitted aud to client', async () => {
    blacklistRepo.exists.mockResolvedValue(false);
    userRepo.findOne.mockResolvedValue({
      id: 10,
      email: 'user@test.com',
      status: UserStatus.ACTIVE,
      userRole: UserRole.USER,
      isEmailVerified: true,
    } as TBUserDefault);

    const res = await strategy.validate({
      sub: 10,
      email: 'user@test.com',
      status: UserStatus.ACTIVE,
      role: UserRole.USER,
      isEmailVerified: true,
    });

    expect(res.aud).toBe('client');
  });

  it('throws UnauthorizedException if token jti is blacklisted', async () => {
    blacklistRepo.exists.mockResolvedValue(true);

    await expect(
      strategy.validate({
        sub: 10,
        email: 'user@test.com',
        status: UserStatus.ACTIVE,
        role: UserRole.USER,
        isEmailVerified: true,
        jti: 'revoked-jti',
      }),
    ).rejects.toThrow(UnauthorizedException);
  });

  it.each([
    [undefined, 0, true],
    [undefined, 1, false],
    [1, 1, true],
    [1, 2, false],
  ])(
    'token version %s against user version %s is accepted: %s',
    async (tokenVersion, userVersion, accepted) => {
      blacklistRepo.exists.mockResolvedValue(false);
      userRepo.findOne.mockResolvedValue({
        id: 10,
        status: UserStatus.ACTIVE,
        userRole: UserRole.USER,
        isEmailVerified: true,
        tokenVersion: userVersion,
      } as TBUserDefault);

      const result = strategy.validate({
        sub: 10,
        email: 'user@test.com',
        status: UserStatus.ACTIVE,
        role: UserRole.USER,
        isEmailVerified: true,
        tokenVersion,
      });
      if (accepted) await expect(result).resolves.toMatchObject({ id: 10 });
      else await expect(result).rejects.toThrow(UnauthorizedException);
    },
  );

  it('throws UnauthorizedException if user is blocked or unverified', async () => {
    blacklistRepo.exists.mockResolvedValue(false);
    userRepo.findOne.mockResolvedValue({
      id: 10,
      status: UserStatus.BLOCKED,
      isEmailVerified: true,
    } as TBUserDefault);

    await expect(
      strategy.validate({
        sub: 10,
        email: 'user@test.com',
        status: UserStatus.ACTIVE,
        role: UserRole.USER,
        isEmailVerified: true,
      }),
    ).rejects.toThrow(UnauthorizedException);
  });
});
