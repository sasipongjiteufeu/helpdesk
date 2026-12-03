import { Transform } from 'class-transformer';
import { IsBoolean, IsDateString, IsNotEmpty, IsString, Matches, MaxLength } from 'class-validator';
import { trimString } from './repair-form-transforms';

/** Section 3 as entered by the agent in the แจ้งซ่อม popup (signing happens in the service). */
export class SaveRepairAgentDto {
  // ชื่อเจ้าหน้าที่ (Operator name).
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  operatorName: string;

  // วันที่เข้าตรวจสอบเครื่องและเข้าซ่อมบำรุง as YYYY-MM-DD (a real calendar date).
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  maintenanceDate: string;

  // ดำเนินการเรียบร้อย (true) or ไม่สามารถดำเนินการซ่อมได้ (false).
  @IsBoolean()
  isCompleted: boolean;

  // วิธีการแก้ปัญหา, or the parts that must be replaced (max 600 so the report fits one page).
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(600)
  resultDetail: string;
}
