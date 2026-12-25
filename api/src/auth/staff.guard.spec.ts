import { ForbiddenException, UnauthorizedException, type ExecutionContext } from '@nestjs/common';
import type { AuthService } from './auth.service.js';
import { StaffGuard } from './staff.guard.js';
import type { Session } from './session.js';

function guardWith(session: Session | null) {
  const auth = { sessionFrom: vi.fn(() => session) } as unknown as AuthService;
  const context = {
    switchToHttp: () => ({ getRequest: () => ({ headers: { cookie: 'session=x' } }) }),
  } as unknown as ExecutionContext;
  return { guard: new StaffGuard(auth), context };
}

const session = (role: Session['role']): Session => ({
  userId: 'u',
  email: 'u@example.test',
  name: 'U',
  role,
  expiresAt: Date.now() + 1000,
});

describe('StaffGuard', () => {
  it('lets staff through', () => {
    const { guard, context } = guardWith(session('staff'));
    expect(guard.canActivate(context)).toBe(true);
  });

  it('lets admins through', () => {
    const { guard, context } = guardWith(session('admin'));
    expect(guard.canActivate(context)).toBe(true);
  });

  it('refuses anonymous callers with 401', () => {
    const { guard, context } = guardWith(null);
    expect(() => guard.canActivate(context)).toThrow(UnauthorizedException);
  });

  it('refuses customers with 403', () => {
    const { guard, context } = guardWith(session('customer'));
    expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
  });
});
