import { Column, Entity, JoinColumn, OneToOne, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import { User } from 'src/user/entities/user.entity';

/**
 * The signature an agent saved once and reuses on every repair form. Replacing it points this row at a
 * NEW file; old files are never overwritten or deleted, so signed versions keep their image.
 */
@Entity('user_signatures')
export class UserSignature {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @OneToOne(() => User, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'User_ID' })
  user: User;

  // File name inside uploads/signatures. Never sent to clients.
  @Column({ name: 'File_Name', type: 'varchar', length: 255 })
  fileName: string;

  @Column({ name: 'Mime_Type', type: 'varchar', length: 50 })
  mimeType: string;

  @Column({ name: 'Sha256', type: 'char', length: 64 })
  sha256: string;

  @UpdateDateColumn({
    name: 'Updated_at',
    type: 'timestamp',
    precision: 3,
    default: () => 'CURRENT_TIMESTAMP(3)',
    onUpdate: 'CURRENT_TIMESTAMP(3)',
  })
  updatedAt: Date;
}
