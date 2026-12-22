import {
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Observable, fromEvent } from 'rxjs';
import { filter } from 'rxjs/operators';
import { Repository } from 'typeorm';
import { JwtPayload } from '@/dtos/jwt.dto';
import { TBUserDefault } from '@/entities/user/user_default.entity';
import { TBTokenBlacklist } from '@/entities/token_blacklist.entity';
import { UserRole, UserStatus } from '@/assets/enum/user.enum';
import { TokenAudience } from '@/common/decorators/audience.decorator';

export interface VerifiedStreamSession {
  userId: number;
  role: UserRole;
  aud: TokenAudience;
  jti?: string;
  expiresAt?: number;
}

export interface SessionRevokedEvent {
  userId: number;
  jti?: string;
}

@Injectable()
export class StreamAuthService {
  constructor(
    private readonly jwtService: JwtService,
    @InjectRepository(TBUserDefault)
    private readonly userRepository: Repository<TBUserDefault>,
    @InjectRepository(TBTokenBlacklist)
    private readonly blacklistRepository: Repository<TBTokenBlacklist>,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  public async verifyStreamToken(
    token: string | undefined,
    expectedAudience?: TokenAudience,
  ): Promise<VerifiedStreamSession> {
    if (!token) {
      throw new UnauthorizedException('Missing stream token');
    }

    let payload: JwtPayload & { exp?: number };
    try {
      payload = this.jwtService.verify<JwtPayload & { exp?: number }>(token);
    } catch {
      throw new UnauthorizedException('Invalid stream token');
    }

    if (payload.jti) await this.assertNotRevoked(payload.jti);

    const user = await this.userRepository.findOne({
      where: { id: Number(payload.sub) },
    });

    if (!user || user.status !== Number(UserStatus.ACTIVE)) {
      throw new UnauthorizedException('User no longer exists or is inactive');
    }

    if (!user.isEmailVerified) {
      throw new UnauthorizedException('User email is not verified');
    }

    if ((payload.tokenVersion ?? 0) !== (user.tokenVersion ?? 0)) {
      throw new UnauthorizedException('Token has been revoked');
    }

    const aud: TokenAudience = payload.aud ?? 'client';
    if (expectedAudience && aud !== expectedAudience) {
      throw new ForbiddenException('Stream token scope mismatch');
    }

    return {
      userId: user.id,
      role: user.userRole,
      aud,
      jti: payload.jti,
      expiresAt: payload.exp === undefined ? undefined : payload.exp * 1000,
    };
  }

  public async verifyNotificationSession(
    token: string | undefined,
    audience?: TokenAudience,
  ): Promise<VerifiedStreamSession & { jti: string; expiresAt: number }> {
    const session = await this.verifyStreamToken(token, audience);
    if (!session.jti || !session.expiresAt || session.expiresAt <= Date.now()) {
      throw new UnauthorizedException('Invalid notification access session');
    }
    const authorized =
      (session.aud === 'client' &&
        [UserRole.USER, UserRole.OWNER].includes(session.role)) ||
      (session.aud === 'cms' &&
        [UserRole.ADMIN, UserRole.OWNER].includes(session.role));
    if (!authorized)
      throw new ForbiddenException('Stream token scope mismatch');
    await this.assertNotRevoked(session.jti);
    return { ...session, jti: session.jti, expiresAt: session.expiresAt };
  }

  public async assertNotRevoked(jti: string): Promise<void> {
    if (await this.blacklistRepository.exists({ where: { jti } })) {
      throw new UnauthorizedException('Token has been revoked');
    }
  }

  public createRevocationSignal(
    userId: number,
    jti?: string,
  ): Observable<SessionRevokedEvent> {
    return fromEvent<SessionRevokedEvent>(
      this.eventEmitter,
      'session.revoked',
    ).pipe(
      filter(
        (event) =>
          event?.userId === userId && (!event.jti || !jti || event.jti === jti),
      ),
    );
  }
}
