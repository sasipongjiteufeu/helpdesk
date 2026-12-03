import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { User } from 'src/user/entities/user.entity';
import { RepairForm } from './repair_form.entity';

/**
 * Section 3 of the repair form (agent side): the current repair result and the signature applied
 * when it was last signed. Never edited in place after signing: re-signing overwrites these values
 * AND writes a new frozen RepairFormVersion, so history is kept there.
 */
@Entity('RepairFormAgent')
export class RepairFormAgent {
  // Unique id of the agent part.
  @PrimaryGeneratedColumn('uuid')
  id: string;

  // The repair form this agent part belongs to (inverse side; the FK lives on RepairForm).
  @OneToOne(() => RepairForm, (repairform) => repairform.repairformAgent)
  repairform: RepairForm;

  // ชื่อเจ้าหน้าที่ / Operator name printed in Section 3.
  @Column({ name: 'Operator_Name', type: 'varchar', length: 120 })
  operatorName: string;

  // วันที่เข้าตรวจสอบเครื่องและเข้าซ่อมบำรุง, kept as a plain YYYY-MM-DD string.
  @Column({ name: 'Maintenance_Date', type: 'date' })
  maintenanceDate: string;

  // True = ดำเนินการเรียบร้อย, false = ไม่สามารถดำเนินการซ่อมได้หรือต้องเปลี่ยนอุปกรณ์อะไหล่.
  @Column({ name: 'Is_Completed', type: 'boolean' })
  isCompleted: boolean;

  // How the problem was solved, or which parts must be replaced.
  @Column({ name: 'Result_Detail', type: 'text' })
  resultDetail: string;

  // The agent who signed the current version of Section 3.
  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'Signed_By' })
  signedBy: User | null;

  // When Section 3 was signed (printed on the วันที่ line under the signature).
  @Column({ name: 'Signed_At', type: 'timestamp', precision: 3, nullable: true })
  signedAt: Date | null;

  // File name (inside uploads/signatures) of the signature image used. Never sent to clients.
  @Column({ name: 'Signature_File', type: 'varchar', length: 255, nullable: true })
  signatureFile: string | null;

  // MIME type of that image (image/png or image/jpeg).
  @Column({ name: 'Signature_Mime', type: 'varchar', length: 50, nullable: true })
  signatureMime: string | null;

  // SHA-256 of the signature image bytes (part of the version fingerprint).
  @Column({ name: 'Signature_Sha256', type: 'char', length: 64, nullable: true })
  signatureSha256: string | null;

  @CreateDateColumn({ name: 'Created_at', type: 'timestamp', precision: 3, default: () => 'CURRENT_TIMESTAMP(3)' })
  createdAt: Date;

  @UpdateDateColumn({
    name: 'Updated_at',
    type: 'timestamp',
    precision: 3,
    default: () => 'CURRENT_TIMESTAMP(3)',
    onUpdate: 'CURRENT_TIMESTAMP(3)',
  })
  updatedAt: Date;
}
