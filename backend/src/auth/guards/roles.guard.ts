// src/auth/guards/roles.guard.ts
import {
  CanActivate, ExecutionContext, Injectable, ForbiddenException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ROLES_KEY } from '../decorators/roles.decorator';
import { RoleEnum } from 'src/role/entities/role.enum';
import { Role } from 'src/role/entities/role.entity';

/**
 * Guard that enforces @Roles(...). The user needs ANY ONE of the listed roles.
 * Routes without @Roles are allowed. Must run after AuthenticatedGuard so req.user exists.
 */
@Injectable()
export class RolesGuard implements CanActivate {
  // Reads the metadata stored by the @Roles decorator.
  constructor(private reflector: Reflector) {}

  canActivate(ctx: ExecutionContext): boolean {
    // Roles required by the route handler, falling back to the controller class.
    const required = this.reflector.getAllAndOverride<RoleEnum[]>(ROLES_KEY, [
      ctx.getHandler(), ctx.getClass(),
    ]);
    if (!required || required.length === 0) return true;

    const req = ctx.switchToHttp().getRequest();
    // Roles of the logged-in user (loaded by SessionSerializer).
    const roles: Role[] | undefined = req.user?.roles;
    if (!roles || roles.length === 0) throw new ForbiddenException('Missing roles');

    // Set of the user's role names for quick lookup.
    const userRoleNames = new Set(roles.map((r) => r.name));
    const ok = required.some((r) => userRoleNames.has(r)); // ANY match
    if (!ok) throw new ForbiddenException('Insufficient role');
    return true;
  }
}
