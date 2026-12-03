// src/admin/dto/update-user-roles.dto.ts
import { IsArray, IsEnum } from 'class-validator';
import { RoleEnum } from 'src/role/entities/role.enum';

/** Body of PATCH /admin/users/:id/roles. */
export class UpdateUserRolesDto {
  // The complete new list of roles for the user (replaces the old list).
  @IsArray()
  @IsEnum(RoleEnum, { each: true })
  roles: RoleEnum[];
}
