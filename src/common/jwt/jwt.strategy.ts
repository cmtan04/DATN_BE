import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { InjectRepository } from '@nestjs/typeorm';
import { Strategy } from 'passport-jwt';
import { Repository } from 'typeorm';

import { JwtPayload } from '@dtos/jwt.dto';
import { UserDecoratorDtoResponse } from '@dtos/user/user.dto';
import { TBUserDefault } from '@/entities/user/user_default.entity';
import { TBTokenBlacklist } from '@/entities/token_blacklist.entity';
import { UserStatus } from '@/assets/enum/user.enum';

const extractBearerToken = (req?: {
  headers?: { authorization?: string };
}): string | null => {
  const authHeader = req?.headers?.authorization;
  if (typeof authHeader !== 'string') return null;
  const [scheme, token] = authHeader.split(' ');
  return scheme?.toLowerCase() === 'bearer' && token ? token : null;
};

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    configService: ConfigService,
    @InjectRepository(TBUserDefault)
    private readonly userRepository: Repository<TBUserDefault>,
    @InjectRepository(TBTokenBlacklist)
    private readonly blacklistRepository: Repository<TBTokenBlacklist>,
  ) {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-call -- @types/passport-jwt is not installed
    super({
      jwtFromRequest: extractBearerToken,
      ignoreExpiration: false,
      secretOrKey: configService.getOrThrow<string>('JWT_ACCESS_SECRET'),
    });
  }

  async validate(payload: JwtPayload): Promise<UserDecoratorDtoResponse> {
    if (payload.jti) {
      const isBlacklisted = await this.blacklistRepository.exists({
        where: { jti: payload.jti },
      });
      if (isBlacklisted) {
        throw new UnauthorizedException('Token has been revoked');
      }
    }

    const user = await this.userRepository.findOne({
      where: { id: payload.sub },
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

    return {
      id: user.id,
      email: user.email,
      status: user.status,
      role: user.userRole,
      aud: payload.aud ?? 'client',
      jti: payload.jti,
    };
  }
}
