import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Ticket } from './ticket.entity';
import { User } from 'src/user/entities/user.entity';

/** A short label (e.g. "printer") an agent attaches to a ticket. Unique per ticket, ignoring case. */
@Entity('Ticket_Tag')
@Index('IDX_Ticket_Tag_Ticket_Normalized', ['ticket', 'normalizedName'], {
  unique: true,
})
export class TicketTag {
  // Unique id of the tag.
  @PrimaryGeneratedColumn('uuid', { name: 'Tag_ID' })
  id: string;

  // The ticket the tag belongs to.
  @ManyToOne(() => Ticket, (ticket) => ticket.tags, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'Ticket_ID' })
  ticket: Ticket;

  // Tag text as typed by the agent (shown in the UI).
  @Column({ name: 'Name', type: 'varchar', length: 80 })
  name: string;

  // Lower-cased/trimmed form used for the uniqueness check, so "Printer" and "printer" are duplicates.
  @Column({ name: 'Normalized_Name', type: 'varchar', length: 80 })
  normalizedName: string;

  // Who created the tag (only they or an admin may delete it).
  @ManyToOne(() => User, (user) => user.ticketTags, { nullable: false })
  @JoinColumn({ name: 'Created_By' })
  createdBy: User;

  // Row creation time (set automatically).
  @CreateDateColumn({
    name: 'Created_at',
    type: 'timestamp',
    precision: 3,
    default: () => 'CURRENT_TIMESTAMP(3)',
  })
  createdAt: Date;

  // Last modification time (updated automatically).
  @UpdateDateColumn({
    name: 'Updated_at',
    type: 'timestamp',
    precision: 3,
    default: () => 'CURRENT_TIMESTAMP(3)',
    onUpdate: 'CURRENT_TIMESTAMP(3)',
  })
  updatedAt: Date;
}
