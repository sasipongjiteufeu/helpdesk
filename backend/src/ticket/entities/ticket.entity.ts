// ticket.entity.ts
import {
  Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne,
  PrimaryGeneratedColumn, UpdateDateColumn, OneToMany,
  OneToOne,   // 👈 add OneToMany
} from 'typeorm';
import { User } from 'src/user/entities/user.entity';
import { TicketStatus } from './ticket-state.enum';
import { TicketImage } from './ticket-image.entity';     // 👈 import
import { TicketMessage } from './ticket-message.entity';
import { TicketParticipant } from './ticket-participant.entity';
import { TicketTag } from './ticket-tag.entity';
import { TicketRating } from './ticket-rating.entity';
import { RepairForm } from 'src/repair_form/entities/repair_form.entity';

/** A support request (repair/IT problem) created by a user and handled by agents. Central entity of the system. */
@Entity('Ticket')
export class Ticket {
  // Auto-increment ticket number shown to users.
   @PrimaryGeneratedColumn({
    name: 'Ticket_ID',
    type: 'int',
    unsigned: true,
  })
  id: number;

  // Short summary of the problem (indexed for searching).
  @Index()
  @Column({ name: 'Title', type: 'varchar', length: 200 })
  title: string;

  // Full description of the problem.
  @Column({ name: 'Detail', type: 'text' })
  detail: string;

  // ⛔️ you can delete the old single-picture column if you don't need it:
  // @Column({ name: 'Picture', type: 'longblob', nullable: true })
  // picture: Buffer | null;

  // The requester who opened the ticket (the owner).
  @ManyToOne(() => User, { nullable: false })
  @JoinColumn({ name: 'ByUser' })
  createdBy: User;

  // The primary agent responsible for the ticket; null while it is unassigned.
  @ManyToOne(() => User, { nullable: true })
  @JoinColumn({ name: 'Commit_By' })
  assignedTo: User | null;

  // Contact phone number of the requester (optional). Never exposed on public lists.
  @Column({ name: 'Tal', type: 'varchar', length: 20, nullable: true })
  tel: string | null;

  // Current state: OPEN -> IN_PROGRESS -> RESOLVED.
  @Column({ name: 'Stat', type: 'enum', enum: TicketStatus, default: TicketStatus.OPEN })
  status: TicketStatus;

  // When the ticket was created (set automatically).
  @CreateDateColumn({
    name: 'Create_at',
    type: 'timestamp',
    precision: 3,
    default: () => 'CURRENT_TIMESTAMP(3)',
  })
  createdAt: Date;

  // Last modification time (updated automatically).
  @UpdateDateColumn({
    type: 'timestamp',
    precision: 3,
    default: () => 'CURRENT_TIMESTAMP(3)',
    onUpdate: 'CURRENT_TIMESTAMP(3)',
  })
  updatedAt: Date;

  // The user who last changed the status (audit trail).
  @ManyToOne(() => User, { nullable: true })
  @JoinColumn({ name: 'lastStatusChangedBy' })
  lastStatusChangedBy?: User | null;

  // First time the ticket moved to IN_PROGRESS (used for response-time/SLA stats).
  @Column({
    name: 'First_In_Progress_At',
    type: 'timestamp',
    precision: 3,
    nullable: true,
  })
  firstInProgressAt: Date | null;

  // 👇 NEW: first time this ticket is resolved
  @Column({
    name: 'Resolved_At',
    type: 'timestamp',
    precision: 3,
    nullable: true,
  })
  resolvedAt: Date | null;

  // 👇 MULTI-IMAGE RELATION
  // Pictures attached to the ticket.
  @OneToMany(() => TicketImage, img => img.ticket, { cascade: true })
  images: TicketImage[];

  // Chat messages of the conversation.
  @OneToMany(() => TicketMessage, message => message.ticket, { cascade: true })
  messages: TicketMessage[];

  // Collaborating agents (besides the primary assignee).
  @OneToMany(() => TicketParticipant, participant => participant.ticket, {
    cascade: true,
  })
  participants: TicketParticipant[];

  // Labels attached by agents.
  @OneToMany(() => TicketTag, tag => tag.ticket, { cascade: true })
  tags: TicketTag[];

  // Satisfaction ratings submitted for this ticket.
  @OneToMany(() => TicketRating, rating => rating.ticket, { cascade: true })
  ratings: TicketRating[];

  // The repair form (ใบแจ้งซ่อม) of this ticket, if one was created. At most one per ticket.
  @OneToOne(() => RepairForm, (repair_form) => repair_form.ticket, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'RepairForm_ID' })
  repair_form: RepairForm | null;
}

export { TicketStatus };
