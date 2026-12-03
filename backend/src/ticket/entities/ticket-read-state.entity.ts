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
 * Remembers how far each user has read a ticket's chat (one row per ticket + user).
 * Used to compute unread-message counts.
 */
@Entity('Ticket_Read_State')
@Index('IDX_ticket_read_state_ticket_user', ['ticket', 'user'], { unique: true })
export class TicketReadState {
  // Unique id of this read-state row.
  @PrimaryGeneratedColumn('uuid', { name: 'Read_State_ID' })
  id: string;

  // The ticket that was read.
  @ManyToOne(() => Ticket, { onDelete: 'CASCADE', nullable: false })
  @JoinColumn({ name: 'Ticket_ID' })
  ticket: Ticket;

  // The user who read it.
  @ManyToOne(() => User, { onDelete: 'CASCADE', nullable: false })
  @JoinColumn({ name: 'User_ID' })
  user: User;

  // Messages created at or before this time count as read.
  @Column({
    name: 'Last_Read_At',
    type: 'timestamp',
    precision: 3,
    nullable: true,
  })
  lastReadAt: Date | null;

  // Id of the newest message the user had seen at that time.
  @Column({
    name: 'Last_Read_Message_ID',
    type: 'varchar',
    length: 36,
    nullable: true,
  })
  lastReadMessageId: string | null;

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
