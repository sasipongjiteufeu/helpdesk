import { Column, Entity, ManyToMany, OneToMany, PrimaryGeneratedColumn } from 'typeorm';
import { User } from 'src/user/entities/user.entity';
import { RoleEnum } from './role.enum';

/** A permission group a user can belong to (one row per RoleEnum value). */
@Entity('roles')
export class Role {
  // Unique role id (UUID).
  @PrimaryGeneratedColumn('uuid')
  id: string;

  // Role name: USER, AGENT or ADMIN (unique).
  @Column({
    type: 'enum',
    enum: RoleEnum,
    unique: true,
  })
  name: RoleEnum;

  // Users that have this role (inverse side of User.roles).
  @ManyToMany(() => User, (u) => u.roles)
  users: User[];
}