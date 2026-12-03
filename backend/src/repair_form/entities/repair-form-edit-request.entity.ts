import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { User } from 'src/user/entities/user.entity';
import { RepairForm } from './repair_form.entity';
import { RepairEditRequestStatus } from './repair-problem-type.enum';

/** A requester's "ส่งเรื่องขอแก้ไข": proposed new values for their part, decided by the signing agent. */
@Entity('repair_form_edit_requests')
@Index('IDX_repair_form_edit_requests_form_status', ['form', 'status'])
export class RepairFormEditRequest {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => RepairForm, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'RepairForm_ID' })
  form: RepairForm;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'Requested_By' })
  requestedBy: User | null;

  // Why the requester wants the change (required).
  @Column({ name: 'Reason', type: 'text' })
  reason: string;

  // JSON of the proposed user-part values (same shape as SaveRepairUserDto).
  @Column({ name: 'Proposed', type: 'longtext' })
  proposed: string;

  @Column({ name: 'Status', type: 'enum', enum: RepairEditRequestStatus, default: RepairEditRequestStatus.PENDING })
  status: RepairEditRequestStatus;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'Decided_By' })
  decidedBy: User | null;

  @Column({ name: 'Decision_Note', type: 'text', nullable: true })
  decisionNote: string | null;

  @Column({ name: 'Decided_At', type: 'timestamp', precision: 3, nullable: true })
  decidedAt: Date | null;

  // Version created when the request was approved.
  @Column({ name: 'Result_Version_No', type: 'int', unsigned: true, nullable: true })
  resultVersionNo: number | null;

  @CreateDateColumn({ name: 'Created_at', type: 'timestamp', precision: 3, default: () => 'CURRENT_TIMESTAMP(3)' })
  createdAt: Date;
}
