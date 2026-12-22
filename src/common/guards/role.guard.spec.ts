import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RolesGuard } from './role.guard';
import { UserRole } from '@/assets/enum/user.enum';

describe('RolesGuard', () => {
  let reflector: jest.Mocked<Reflector>;
  let guard: RolesGuard;

  beforeEach(() => {
    reflector = {
      getAllAndOverride: jest.fn(),
    } as unknown as jest.Mocked<Reflector>;
    guard = new RolesGuard(reflector);
  });

  const makeContext = (user?: Record<string, unknown>) =>
    ({
      getHandler: () => jest.fn(),
      getClass: () => jest.fn(),
      switchToHttp: () => ({
        getRequest: () => ({ user }),
      }),
    }) as unknown as ExecutionContext;

  it('allows access when no roles or audiences are required', () => {
    reflector.getAllAndOverride.mockReturnValue(undefined);
    expect(guard.canActivate(makeContext())).toBe(true);
  });

  it('allows matching role and matching cms audience', () => {
    reflector.getAllAndOverride
      .mockReturnValueOnce([UserRole.OWNER])
      .mockReturnValueOnce(['cms']);

    expect(
      guard.canActivate(makeContext({ role: UserRole.OWNER, aud: 'cms' })),
    ).toBe(true);
  });

  it('rejects Owner using client audience on cms route', () => {
    reflector.getAllAndOverride
      .mockReturnValueOnce([UserRole.OWNER])
      .mockReturnValueOnce(['cms']);

    expect(() =>
      guard.canActivate(makeContext({ role: UserRole.OWNER, aud: 'client' })),
    ).toThrow(ForbiddenException);
  });

  it('rejects insufficient role', () => {
    reflector.getAllAndOverride
      .mockReturnValueOnce([UserRole.ADMIN])
      .mockReturnValueOnce(['cms']);

    expect(() =>
      guard.canActivate(makeContext({ role: UserRole.OWNER, aud: 'cms' })),
    ).toThrow(ForbiddenException);
  });
});
