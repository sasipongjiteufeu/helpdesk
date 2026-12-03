import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Ticket } from './ticket.entity';
import { User } from 'src/user/entities/user.entity';
import { TicketMessageAttachment } from './ticket-message-attachment.entity';

/** One chat message inside a ticket conversation (text and/or attachments). */
@Entity('Ticket_Message')
export class TicketMessage {
  // Unique id of the message.
  @PrimaryGeneratedColumn('uuid', { name: 'Message_ID' })
  id: string;

  // The ticket this message belongs to (deleted with the ticket).
  @ManyToOne(() => Ticket, (ticket) => ticket.messages, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'Ticket_ID' })
  ticket: Ticket;

  // The user who wrote it.
  @ManyToOne(() => User, (user) => user.ticketMessages, { nullable: false })
  @JoinColumn({ name: 'Sender_ID' })
  sender: User;

  // Message text; null when the message only contains attachments.
  @Column({ name: 'Message', type: 'text', nullable: true })
  message: string | null;

  // When the message was sent (set automatically).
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

  // Files attached to this message (saved together with it).
  @OneToMany(() => TicketMessageAttachment, (attachment) => attachment.message, {
    cascade: true,
  })
  attachments: TicketMessageAttachment[];
}
