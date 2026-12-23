import { ExecutionContext, Injectable, Logger } from '@nestjs/common';
import type { Request } from 'express';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { appError } from '@common/errors/app-error';
import { logSafe } from '@common/errors/log-safe';

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  private readonly logger = new Logger(JwtAuthGuard.name);

  constructor(private readonly reflector: Reflector) {
    super();
  }

  /**
   * Decide whether the current request can continue.
   */
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    const request = context.switchToHttp().getRequest<Request>();

    if (isPublic) {
      const authorization = request.headers.authorization;

      if (!authorization?.startsWith('Bearer ')) {
        return true;
      }

      try {
        await Promise.resolve(
          super.canActivate(context) as boolean | Promise<boolean>,
        );
      } catch (err) {
        this.logger.error('Authentication failed for public route!');
        this.logger.error(logSafe(err));
      }

      return true;
    }

    return await Promise.resolve(
      super.canActivate(context) as boolean | Promise<boolean>,
    );
  }

  /**
   * Handle the result after Passport has validated the JWT.
   */
  handleRequest<TUser = any>(err: any, user: any, info: any): TUser {
    if (err || !user) {
      this.logger.error('Authentication failed!');

      if (info) {
        this.logger.error('Auth Info: ' + JSON.stringify(info));
      }

      if (err) {
        this.logger.error(logSafe(err));
      }

      throw err ?? appError('AUTH_REQUIRED');
    }

    return user as TUser;
  }
}
