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

/**
 * An agent collaborating on a ticket besides the primary assigned agent.
 * Rows are soft-removed (isActive = false) so the history is kept.
 */
@Entity('Ticket_Participant')
@Index('IDX_Ticket_Participant_Ticket_Agent_Active', ['ticket', 'agent', 'isActive'])
export class TicketParticipant {
  // Unique id of this participation record.
  @PrimaryGeneratedColumn('uuid', { name: 'Participant_ID' })
  id: string;

  // The ticket being worked on (rows are deleted with the ticket).
  @ManyToOne(() => Ticket, (ticket) => ticket.participants, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'Ticket_ID' })
  ticket: Ticket;

  // The collaborating agent.
  @ManyToOne(() => User, (user) => user.ticketParticipants, {
    nullable: false,
  })
  @JoinColumn({ name: 'Agent_ID' })
  agent: User;

  // Who added this agent (null if unknown).
  @ManyToOne(() => User, { nullable: true })
  @JoinColumn({ name: 'Joined_By' })
  joinedBy: User | null;

  // When the agent joined the ticket.
  @Column({
    name: 'Joined_At',
    type: 'timestamp',
    precision: 3,
    default: () => 'CURRENT_TIMESTAMP(3)',
  })
  joinedAt: Date;

  // false once the agent has left or been removed.
  @Column({ name: 'Is_Active', type: 'boolean', default: true })
  isActive: boolean;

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
