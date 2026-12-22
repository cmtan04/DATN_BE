import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { JwtService } from '@nestjs/jwt';
import { firstValueFrom } from 'rxjs';
import { Repository } from 'typeorm';
import { StreamAuthService } from './stream-auth.service';
import { TBUserDefault } from '@/entities/user/user_default.entity';
import { TBTokenBlacklist } from '@/entities/token_blacklist.entity';
import { UserRole, UserStatus } from '@/assets/enum/user.enum';

describe('StreamAuthService', () => {
  let service: StreamAuthService;
  let jwtService: jest.Mocked<JwtService>;
  let userRepo: jest.Mocked<Repository<TBUserDefault>>;
  let blacklistRepo: jest.Mocked<Repository<TBTokenBlacklist>>;
  let eventEmitter: EventEmitter2;

  beforeEach(() => {
    jwtService = {
      verify: jest.fn(),
    } as unknown as jest.Mocked<JwtService>;
    userRepo = {
      findOne: jest.fn(),
    } as unknown as jest.Mocked<Repository<TBUserDefault>>;
    blacklistRepo = {
      exists: jest.fn(),
    } as unknown as jest.Mocked<Repository<TBTokenBlacklist>>;
    eventEmitter = new EventEmitter2();

    service = new StreamAuthService(
      jwtService,
      userRepo,
      blacklistRepo,
      eventEmitter,
    );
  });

  it('rejects missing token or blacklisted jti', async () => {
    await expect(service.verifyStreamToken(undefined)).rejects.toThrow(
      UnauthorizedException,
    );

    jwtService.verify.mockReturnValue({
      sub: 5,
      jti: 'jti-revoked',
      aud: 'client',
    });
    blacklistRepo.exists.mockResolvedValue(true);

    await expect(service.verifyStreamToken('tok')).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('rejects a stream token issued before the password changed', async () => {
    jwtService.verify.mockReturnValue({ sub: 5, jti: 'jti-ok' });
    blacklistRepo.exists.mockResolvedValue(false);
    userRepo.findOne.mockResolvedValue({
      id: 5,
      userRole: UserRole.USER,
      status: UserStatus.ACTIVE,
      isEmailVerified: true,
      tokenVersion: 1,
    } as TBUserDefault);

    await expect(service.verifyStreamToken('tok')).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('rejects audience mismatch with ForbiddenException', async () => {
    jwtService.verify.mockReturnValue({
      sub: 5,
      jti: 'jti-ok',
      aud: 'cms',
    });
    blacklistRepo.exists.mockResolvedValue(false);
    userRepo.findOne.mockResolvedValue({
      id: 5,
      userRole: UserRole.OWNER,
      status: UserStatus.ACTIVE,
      isEmailVerified: true,
    } as TBUserDefault);

    await expect(service.verifyStreamToken('tok', 'client')).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('emits revocation signal when session.revoked matches userId and jti', async () => {
    const signal$ = service.createRevocationSignal(5, 'jti-1');
    const promise = firstValueFrom(signal$);

    eventEmitter.emit('session.revoked', { userId: 5, jti: 'other-jti' });
    eventEmitter.emit('session.revoked', { userId: 5, jti: 'jti-1' });

    await expect(promise).resolves.toEqual({ userId: 5, jti: 'jti-1' });
  });
});
