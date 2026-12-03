import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinTable,
  ManyToMany,
  OneToMany,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Role } from 'src/role/entities/role.entity';
import { TicketMessage } from 'src/ticket/entities/ticket-message.entity';
import { TicketParticipant } from 'src/ticket/entities/ticket-participant.entity';
import { TicketTag } from 'src/ticket/entities/ticket-tag.entity';
import { TicketRating } from 'src/ticket/entities/ticket-rating.entity';

/** A person who can log in (always via Google; no passwords are stored). */
@Entity('users')
export class User {

  // Unique user id (UUID); this is what the session stores.
  @PrimaryGeneratedColumn('uuid')
  id: string;

  // Login e-mail address (unique).
  @Index({ unique: true })
  @Column({ length: 160 })
  email: string;

  // OAuth fields (no passwords stored)
  // Login provider name; always 'google' today.
  @Column({ type: 'varchar', length: 40, default: 'google' })
  provider: string;

  // 👇 important: force varchar, not inferred Object
  // The account's unique id at the provider (Google "sub"/profile id).
  @Index({ unique: true })
  @Column({ type: 'varchar', length: 128, nullable: true })
  providerId?: string | null;

  // 👇 NEW: Google display name
  @Column({ name: 'FullName', type: 'varchar', length: 255, nullable: true })
  name: string | null;

  // 👇 NEW: Google profile picture url
  @Column({ name: 'AvatarUrl', type: 'text', nullable: true })
  avatarUrl: string | null;
  
  // Roles granted to this user (USER/AGENT/ADMIN). Eager: always loaded with the user.
  @ManyToMany(() => Role, (r) => r.users, { eager: true })
  @JoinTable({
    name: 'user_roles',
    joinColumn: { name: 'user_id', referencedColumnName: 'id' },
    inverseJoinColumn: { name: 'role_id', referencedColumnName: 'id' },
  })
  roles: Role[];

  // When the account was first created.
  @CreateDateColumn({ type: 'timestamp',                // ✅ MySQL
  precision: 3,                     // optional millis
  default: () => 'CURRENT_TIMESTAMP(3)',
})
createdAt: Date;
  //RoleEnum: any;

  // Inverse sides of relations (no columns here): everything this user has created.
  // Chat messages the user sent.
  @OneToMany(() => TicketMessage, (message) => message.sender)
  ticketMessages: TicketMessage[];

  // Tickets the user collaborates on as an extra agent.
  @OneToMany(() => TicketParticipant, (participant) => participant.agent)
  ticketParticipants: TicketParticipant[];

  // Tags the user created.
  @OneToMany(() => TicketTag, (tag) => tag.createdBy)
  ticketTags: TicketTag[];

  // Ratings the user submitted.
  @OneToMany(() => TicketRating, (rating) => rating.user)
  ticketRatings: TicketRating[];

}

