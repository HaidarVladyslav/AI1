import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';
import { AuthService } from './auth.service.js';

/** Lets through staff and admins only. Anonymous callers get 401, signed-in customers get 403. */
@Injectable()
export class StaffGuard implements CanActivate {
  constructor(private readonly auth: AuthService) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();
    const session = this.auth.sessionFrom(req.headers.cookie);
    if (!session) throw new UnauthorizedException('Sign in to use the ticket tools.');
    if (session.role !== 'staff' && session.role !== 'admin') {
      throw new ForbiddenException('Only staff can use the ticket tools.');
    }
    return true;
  }
}
