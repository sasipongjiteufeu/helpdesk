import { Column, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { User } from 'src/user/entities/user.entity';
import { RepairForm } from './repair_form.entity';
import { RepairFormVersionEvent } from './repair-problem-type.enum';

/**
 * One frozen, signed state of a repair form. APPEND-ONLY: no code path updates or deletes these rows.
 * `contentHash` = SHA-256 over (versionNo, event, actor, time, snapshot, prevHash), chained to the
 * previous version, so any later change, removal or reordering is detectable (see repair-form-integrity.ts).
 */
@Entity('repair_form_versions')
@Index('UQ_repair_form_versions_form_no', ['form', 'versionNo'], { unique: true })
export class RepairFormVersion {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => RepairForm, (form) => form.versions, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'RepairForm_ID' })
  form: RepairForm;

  // 1, 2, 3 ... (ฉบับที่ N).
  @Column({ name: 'Version_No', type: 'int', unsigned: true })
  versionNo: number;

  @Column({ name: 'Event', type: 'enum', enum: RepairFormVersionEvent })
  event: RepairFormVersionEvent;

  // Who caused this version (signer, submitter or approver).
  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'Actor_ID' })
  actor: User | null;

  // Actor id exactly as hashed (kept even if the user row is later removed).
  @Column({ name: 'Actor_Ref', type: 'varchar', length: 36, nullable: true })
  actorRef: string | null;

  // Edit request applied by an EDIT_APPROVED version.
  @Column({ name: 'Approved_Request_ID', type: 'varchar', length: 36, nullable: true })
  approvedRequestId: string | null;

  // Canonical JSON of everything the report prints.
  @Column({ name: 'Snapshot', type: 'longtext' })
  snapshot: string;

  @Column({ name: 'Prev_Hash', type: 'char', length: 64, nullable: true })
  prevHash: string | null;

  @Column({ name: 'Content_Hash', type: 'char', length: 64 })
  contentHash: string;

  // Set by the service (not the database) because it is part of the hashed content.
  @Column({ name: 'Created_at', type: 'timestamp', precision: 3, default: () => 'CURRENT_TIMESTAMP(3)' })
  createdAt: Date;
}
