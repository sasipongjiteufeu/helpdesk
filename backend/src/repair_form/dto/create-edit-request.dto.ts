import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { SaveRepairUserDto } from './save-repair-user.dto';
import { trimString } from './repair-form-transforms';

/** "ส่งเรื่องขอแก้ไข": the requester's complete new values plus why they need the change. */
export class CreateEditRequestDto extends SaveRepairUserDto {
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  reason: string;
}
