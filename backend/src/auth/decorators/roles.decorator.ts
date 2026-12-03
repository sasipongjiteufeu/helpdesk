// src/auth/decorators/roles.decorator.ts
import { SetMetadata } from '@nestjs/common';
import { RoleEnum } from 'src/role/entities/role.enum';
// Metadata key under which the required roles are stored (read by RolesGuard).
export const ROLES_KEY = 'roles';
/** Decorator: @Roles(RoleEnum.ADMIN, ...) marks which roles may call a route/controller. */
export const Roles = (...roles: RoleEnum[]) => SetMetadata(ROLES_KEY, roles);
