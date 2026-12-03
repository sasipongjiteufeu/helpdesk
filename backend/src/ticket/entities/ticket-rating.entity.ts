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

/** A user's satisfaction rating (with optional comment) for a ticket. One rating per user per ticket. */
@Entity('ticket_ratings')
@Index('UQ_ticket_ratings_ticket_user', ['ticket', 'user'], { unique: true })
export class TicketRating {
  // Auto-increment id.
  @PrimaryGeneratedColumn({
    name: 'Rating_ID',
    type: 'int',
    unsigned: true,
  })
  id: number;

  // The rated ticket.
  @ManyToOne(() => Ticket, (ticket) => ticket.ratings, {
    nullable: false,
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'Ticket_ID' })
  ticket: Ticket;

  // The user who gave the rating.
  @ManyToOne(() => User, (user) => user.ticketRatings, {
    nullable: false,
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'User_ID' })
  user: User;

  // Star score (the API validates the allowed range, 1-5).
  @Column({ name: 'Rating', type: 'tinyint', unsigned: true })
  rating: number;

  // Optional free-text feedback.
  @Column({ name: 'Comment', type: 'text', nullable: true })
  comment: string | null;

  // Row creation time (set automatically).
  @CreateDateColumn({
    name: 'Created_at',
    type: 'timestamp',
    precision: 3,
    default: () => 'CURRENT_TIMESTAMP(3)',
  })
  createdAt: Date;

  // Last modification time (updated automatically, e.g. when the rating is edited).
  @UpdateDateColumn({
    name: 'Updated_at',
    type: 'timestamp',
    precision: 3,
    default: () => 'CURRENT_TIMESTAMP(3)',
    onUpdate: 'CURRENT_TIMESTAMP(3)',
  })
  updatedAt: Date;
}
