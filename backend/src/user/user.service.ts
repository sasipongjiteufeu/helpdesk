import { Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { InjectRepository } from '@nestjs/typeorm';
import { User } from './entities/user.entity';
import { Role } from 'src/role/entities/role.entity';
import { Repository } from 'typeorm';
import { RoleEnum } from 'src/role/entities/role.enum';
import { UUID } from 'crypto';

/** User lookups and Google-login account creation. */
@Injectable()
export class UserService {
  constructor(
    // User table.
    @InjectRepository(User) private usersRepository: Repository<User>,
    // Role table (to attach the default role).
    @InjectRepository(Role) private rolesRepository: Repository<Role>,
  ) { }

  /** Finds a user by id together with their roles (used to restore the session user); null if none. */
  async findByIdWithRoles(id: string) {
    return this.usersRepository.findOne({
      where: { id },
      relations: ['roles'],
    })
  }
  /** Finds a user by e-mail WITHOUT roles; null if none. */
  async findByEmail(email: string) {
    return this.usersRepository.findOne({ where: { email } });
  }

  /** Finds a user by e-mail together with their roles; null if none. */
  async findByEmailWithRoles(email: string) {
    return this.usersRepository.findOne({
      where: { email },
      relations: ['roles'], // IMPORTANT: many-to-many
    });
  }

  /** Returns the USER role row, creating it if the roles table does not have it yet. */
  private async getOrCreateDefaultRole(): Promise<Role> {
    let role = await this.rolesRepository.findOne({ where: { name: RoleEnum.USER } });
    if (!role) {
      role = this.rolesRepository.create({ name: RoleEnum.USER });
      role = await this.rolesRepository.save(role);
    }
    return role;
  }

  /**
   * Called on every Google login. Only university e-mail domains are accepted (@sru.ac.th,
   * @student.sru.ac.th, @creditbank.sru.ac.th), otherwise throws 401. An existing user gets their
   * provider id, name and avatar refreshed (and the USER role if they have none); an unknown e-mail
   * creates a new user with the USER role.
   * `email`/`providerId`/`name`/`avatarUrl` come from the Google profile.
   */
  async findOrCreateGoogleUser(
    email: string,
    providerId: string,
    name?: string | null,
    avatarUrl?: string | null,
  ) {
  
  // True when the e-mail belongs to an allowed university domain.
  const allowed =
    email?.endsWith('@sru.ac.th') ||
    email?.endsWith('@student.sru.ac.th')||
    email?.endsWith('@creditbank.sru.ac.th');

  if (!allowed) {
    throw new UnauthorizedException('Unauthorized domain');
  } //check if that use @sru.ac.th Doman?
    // Existing account for this e-mail, if any.
    let user = await this.findByEmailWithRoles(email);

    if (user) {
      if (!user.providerId) {
        user.provider = 'google';
        user.providerId = providerId;

      } //this method is for check that user have user provider? if not servic will add provider

      if (name && user.name !== name) {
        user.name = name;
      }
      if (avatarUrl && user.avatarUrl !== avatarUrl) {
        user.avatarUrl = avatarUrl;
      }

      // ensure USER role at least
      if (!user.roles || user.roles.length === 0) {
        // The USER role.
        const defaultRole = await this.getOrCreateDefaultRole();
        user.roles = [defaultRole];
      }

      return await this.usersRepository.save(user);
    }

    // no user yet → create from Google info
    // The USER role for the new account.
    const defaultRole = await this.getOrCreateDefaultRole();
    // New, not yet saved user.
    const newUser = this.usersRepository.create({
      email,
      provider: 'google',
      providerId,
      name: name ?? null,          // 👈 NEW
      avatarUrl: avatarUrl ?? null, // 👈 NEW
      roles: [defaultRole],
    });
    return await this.usersRepository.save(newUser);
  }

  /**
   * Lists all users with the AGENT role (sorted by name, then e-mail), optionally filtered by a text that
   * must appear in the name or e-mail. Used to pick ticket collaborators.
   */
  async listAgents(search?: string) {
    // Query: users joined with their AGENT role.
    const qb = this.usersRepository
      .createQueryBuilder('user')
      .innerJoinAndSelect('user.roles', 'role')
      .where('role.name = :agentRole', { agentRole: RoleEnum.AGENT })
      .orderBy('user.name', 'ASC')
      .addOrderBy('user.email', 'ASC');

    // Trimmed search text.
    const term = search?.trim();
    if (term) {
      qb.andWhere('(LOWER(user.name) LIKE :q OR LOWER(user.email) LIKE :q)', {
        q: `%${term.toLowerCase()}%`,
      });
    }

    // Matching agents.
    const users = await qb.getMany();

    return users.map((user) => ({
      id: user.id,
      email: user.email,
      name: user.name,
      roles: (user.roles ?? []).map((role) => role.name),
    }));
  }
}
