import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ROLE_KEY } from '../decorators/role.decorator';
import { AUDIENCE_KEY, TokenAudience } from '../decorators/audience.decorator';
import { UserDecoratorDtoResponse } from '@/dtos/user/user.dto';
import { UserRole } from '@/assets/enum/user.enum';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<UserRole[]>(
      ROLE_KEY,
      [context.getHandler(), context.getClass()],
    );
    const requiredAudiences = this.reflector.getAllAndOverride<TokenAudience[]>(
      AUDIENCE_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!requiredRoles?.length && !requiredAudiences?.length) {
      return true;
    }

    const { user } = context.switchToHttp().getRequest<{
      user?: UserDecoratorDtoResponse;
    }>();

    if (!user) {
      throw new ForbiddenException();
    }

    if (requiredRoles?.length && !requiredRoles.includes(user.role)) {
      throw new ForbiddenException('Insufficient role permissions');
    }

    if (requiredAudiences?.length) {
      const tokenAudience: TokenAudience = user.aud ?? 'client';
      if (!requiredAudiences.includes(tokenAudience)) {
        throw new ForbiddenException(
          'Token scope is not authorized for this platform',
        );
      }
    }

    return true;
  }
}
