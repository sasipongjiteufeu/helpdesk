// src/auth/guards/authenticated.guard.ts
import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';

/** Guard: only lets the request through when the user has a valid logged-in session (otherwise 403). */
@Injectable()
export class AuthenticatedGuard implements CanActivate {
  canActivate(ctx: ExecutionContext): boolean {
    // The underlying Express request; Passport adds isAuthenticated() to it.
    const req = ctx.switchToHttp().getRequest();
    return typeof req.isAuthenticated === 'function' && req.isAuthenticated();
  }
}
