import { Transform } from 'class-transformer';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { trimOrNull } from './repair-form-transforms';

/** Optional note when approving (ยืนยันการแก้ไข) or rejecting (ไม่ยืนยัน) an edit request. */
export class DecideEditRequestDto {
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string | null;
}
