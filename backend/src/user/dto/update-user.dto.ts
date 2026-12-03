import { PartialType } from '@nestjs/mapped-types';
import { CreateUserDto } from './create-user.dto';

/** Placeholder DTO (no user-update API exists). */
export class UpdateUserDto extends PartialType(CreateUserDto) {
    
}
