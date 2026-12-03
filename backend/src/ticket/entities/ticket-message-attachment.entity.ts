import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { TicketMessage } from './ticket-message.entity';

/** A file attached to a chat message (metadata only; the file itself is stored on disk). */
@Entity('Ticket_Message_Attachment')
export class TicketMessageAttachment {
  // Unique id of the attachment.
  @PrimaryGeneratedColumn('uuid', { name: 'Attachment_ID' })
  id: string;

  // The message it is attached to (deleted with the message).
  @ManyToOne(() => TicketMessage, (message) => message.attachments, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'Message_ID' })
  message: TicketMessage;

  // File name as the user uploaded it (shown in the UI / used for download).
  @Column({ name: 'Original_Name', type: 'varchar', length: 255 })
  originalName: string;

  // Generated unique name used on disk.
  @Column({ name: 'Filename', type: 'varchar', length: 255 })
  filename: string;

  // Content type (e.g. application/pdf), used when serving the file.
  @Column({ name: 'MimeType', type: 'varchar', length: 100 })
  mimeType: string;

  // File size in bytes.
  @Column({ name: 'Size', type: 'int' })
  size: number;

  // Location of the file on the server's disk.
  @Column({ name: 'Path', type: 'varchar', length: 512 })
  path: string;

  // Upload time (set automatically).
  @CreateDateColumn({
    name: 'Created_at',
    type: 'timestamp',
    precision: 3,
    default: () => 'CURRENT_TIMESTAMP(3)',
  })
  createdAt: Date;
}
