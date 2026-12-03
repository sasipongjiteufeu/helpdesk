import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  OneToMany,
  OneToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Ticket } from 'src/ticket/entities/ticket.entity';
import { RepairFormAgent } from './repair_form_agent.entity';
import { RepairProblemType } from './repair-problem-type.enum';
import { RepairFormVersion } from './repair-form-version.entity';

/**
 * The ARIT repair form of one ticket (one-to-one). Holds the requester's part (Sections 1-2) and links
 * to the agent part (Section 3). The values here are the CURRENT state; every signed state is frozen in
 * RepairFormVersion, and the report is printed from the latest version.
 */
@Entity('RepairForm')
export class RepairForm {
  @PrimaryGeneratedColumn('uuid')
  report_id: string;

  // The ticket this form belongs to (the FK lives on Ticket.RepairForm_ID).
  @OneToOne(() => Ticket, (ticket) => ticket.repair_form)
  ticket: Ticket;

  // ตำแหน่ง (Position). Null until the requester submits.
  @Column({ name: 'position', type: 'varchar', length: 120, nullable: true })
  position: string | null;

  // สังกัดหน่วยงาน (Faculty/Department).
  @Column({ name: 'department', type: 'varchar', length: 160, nullable: true })
  department: string | null;

  // โทรศัพท์ (Mobile), digits only.
  @Column({ name: 'Phone_tel', type: 'varchar', length: 11, nullable: true })
  Phone_tel: string | null;

  // โทรศัพท์ภายใน (Extension No.), digits only.
  @Column({ name: 'teble_tel', type: 'varchar', length: 11, nullable: true })
  teble_tel: string | null;

  // หมายเลขครุภัณฑ์ (Computer ID. No.).
  @Column({ name: 'asset_code', type: 'varchar', length: 30, nullable: true })
  asset_code: string | null;

  // Ticked problem categories of Section 2.
  @Column({ name: 'Problem_Types', type: 'simple-array', nullable: true })
  problemTypes: RepairProblemType[];

  // Text next to "โปรแกรม (Software)".
  @Column({ name: 'Software_Detail', type: 'varchar', length: 200, nullable: true })
  softwareDetail: string | null;

  // Text next to "อื่นๆ ระบุ (Others)".
  @Column({ name: 'Other_Detail', type: 'varchar', length: 200, nullable: true })
  otherDetail: string | null;

  // First time the requester submitted their part; after that it changes only via approved edit requests.
  @Column({ name: 'Submitted_At', type: 'timestamp', precision: 3, nullable: true })
  submittedAt: Date | null;

  // Number of the latest frozen version (0 = none yet).
  @Column({ name: 'Current_Version', type: 'int', unsigned: true, default: 0 })
  currentVersion: number;

  // Section 3 (agent part).
  @OneToOne(() => RepairFormAgent, (repairformAgent) => repairformAgent.repairform)
  @JoinColumn({ name: 'RepairFormAgent_ID' })
  repairformAgent: RepairFormAgent;

  // Frozen signed versions (append-only).
  @OneToMany(() => RepairFormVersion, (version) => version.form)
  versions: RepairFormVersion[];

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
