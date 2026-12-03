import { RoleEnum } from 'src/role/entities/role.enum';
import { IsEnum } from 'class-validator';

/** A role by name. */
export class CreateRoleDto {
  // One of USER, AGENT, ADMIN.
  @IsEnum(RoleEnum)
  name: RoleEnum;
}
