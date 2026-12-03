// src/auth/role.utils.ts
import { RoleEnum } from 'src/role/entities/role.enum';

/** True when the user has exactly this role. Safe if `roles` is missing. */
export function hasRole(user: { roles?: { name?: RoleEnum }[] }, role: RoleEnum) {
  return Array.isArray(user?.roles) && user.roles.some(r => r?.name === role);
}

/** True when the user has at least one of the given roles (logical OR). */
export function hasAnyRole(user: { roles?: { name?: RoleEnum }[] }, roles: RoleEnum[]) {
  return roles.some(r => hasRole(user, r));
}
