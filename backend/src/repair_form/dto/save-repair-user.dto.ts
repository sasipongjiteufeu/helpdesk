import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import { RepairProblemType } from '../entities/repair-problem-type.enum';
import { phoneDigitsOrNull, trimOrNull, trimString } from './repair-form-transforms';

/**
 * Sections 1-2 as entered by the requester. Cross-field rules (at least one phone, detail text for
 * SOFTWARE/OTHER) are checked in RepairFormService.
 */
export class SaveRepairUserDto {
  // ตำแหน่ง (Position).
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  position: string;

  // สังกัดหน่วยงาน (Faculty/Department).
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  department: string;

  // โทรศัพท์ (Mobile): spaces/dashes removed, then 3-11 digits.
  @Transform(phoneDigitsOrNull)
  @IsOptional()
  @Matches(/^\d{3,11}$/, { message: 'เบอร์โทรศัพท์ต้องเป็นตัวเลข 3-11 หลัก' })
  phoneTel?: string | null;

  // โทรศัพท์ภายใน (Extension No.).
  @Transform(phoneDigitsOrNull)
  @IsOptional()
  @Matches(/^\d{3,11}$/, { message: 'เบอร์ภายในต้องเป็นตัวเลข 3-11 หลัก' })
  extensionTel?: string | null;

  // หมายเลขครุภัณฑ์ (Computer ID. No.).
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(30)
  assetCode?: string | null;

  // Ticked problem categories (at least one, no duplicates).
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(6)
  @ArrayUnique()
  @IsEnum(RepairProblemType, { each: true })
  problemTypes: RepairProblemType[];

  // Text for "โปรแกรม (Software)".
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(200)
  softwareDetail?: string | null;

  // Text for "อื่นๆ ระบุ (Others)".
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(200)
  otherDetail?: string | null;
}
