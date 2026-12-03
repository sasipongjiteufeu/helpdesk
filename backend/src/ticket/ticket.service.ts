// src/ticket/ticket.service.ts
import {
  BadRequestException,
  Injectable,
  NotFoundException,
  ForbiddenException,
  ConflictException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, FindOptionsWhere } from 'typeorm';
import { Ticket, TicketStatus } from './entities/ticket.entity';
import { CreateTicketDto } from './dto/create-ticket.dto';
import { UpdateTicketDto } from './dto/update-ticket.dto';
import { AssignTicketDto, ChangeTicketStatusDto } from './dto/ticket-mutations.dto';
import { User } from 'src/user/entities/user.entity';
import { RoleEnum } from 'src/role/entities/role.enum';
import { hasAnyRole, hasRole } from 'src/auth/role.utile';
import { TicketImage } from './entities/ticket-image.entity';
import { TicketParticipant } from './entities/ticket-participant.entity';
import { TicketMessage } from './entities/ticket-message.entity';
import { TicketReadState } from './entities/ticket-read-state.entity';
import { EmailService } from 'src/email/email.service';
import { TelegramNotifyService } from 'src/telegram-notify/telegram-notify.service';
import * as fs from 'fs';
import * as path from 'path';
import { FilterTicketDto, TicketFilterName } from './dto/filter-ticket.dto';
import { LeaveTicketDto } from './dto/leave-ticket.dto';
import { ListTicketParticipantsDto } from './dto/list-ticket-participants.dto';
import { AddTicketAgentsDto } from './dto/add-ticket-agents.dto';
import { CreateTicketTagDto } from './dto/create-ticket-tag.dto';
import { ListTicketTagsDto } from './dto/list-ticket-tags.dto';
import { UpsertTicketRatingDto } from './dto/upsert-ticket-rating.dto';
import {
  canAccessTicket,
  canActOnTicket,
  canManageTicketParticipants,
  isTicketAssignedAgent,
  isTicketParticipant,
  ticketAllowsAddingParticipants,
  userHasAgentRole,
} from './ticket-permissions';
import { AppCacheService } from 'src/cache/app-cache.service';
import { TicketTag } from './entities/ticket-tag.entity';
import { TicketRating } from './entities/ticket-rating.entity';

/**
 * Core ticket business logic: creating/listing/updating/deleting tickets, assignment,
 * status changes, collaborators, tags, ratings and image access.
 * Every method that takes a `user` re-checks permissions here (see ticket-permissions.ts)
 * because the controller only checks roles. Cached lists are cleared after each change.
 */
@Injectable()
export class TicketService {
  constructor(
    // Ticket table.
    @InjectRepository(Ticket) private readonly repo: Repository<Ticket>,
    // User table (second handle; `users` below is the one mostly used).
    @InjectRepository(User) private readonly usersRepo: Repository<User>,
    // Ticket pictures table.
    @InjectRepository(TicketImage) private readonly images: Repository<TicketImage>,
    // Collaborating agents table.
    @InjectRepository(TicketParticipant)
    private readonly participants: Repository<TicketParticipant>,
    // Chat messages table (used for unread counts).
    @InjectRepository(TicketMessage)
    private readonly messages: Repository<TicketMessage>,
    // Per-user last-read markers.
    @InjectRepository(TicketReadState)
    private readonly readStates: Repository<TicketReadState>,
    // Ticket tags table.
    @InjectRepository(TicketTag)
    private readonly tags: Repository<TicketTag>,
    // Ticket ratings table.
    @InjectRepository(TicketRating)
    private readonly ratings: Repository<TicketRating>,
    // User table.
    @InjectRepository(User) private readonly users: Repository<User>,
    // Sends notification e-mails.
    private readonly email: EmailService,
    // Sends Telegram notifications.
    private readonly telegramNotify: TelegramNotifyService,
    // In-memory cache for list/stat results.
    private readonly cache: AppCacheService,
  ) {}

  /** Converts an absolute file path to a project-relative path with forward slashes (null if empty). */
  private relativePath(absPath: string | undefined | null): string | null {
    if (!absPath) return null;
    return path.relative(process.cwd(), absPath).replace(/\\/g, '/');
  }

  /** Deletes a file from disk, silently ignoring a missing file or any error (best-effort cleanup). */
  private deleteFileIfExists(filePath: string | null | undefined) {
    if (!filePath) return;
    try {
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    } catch {
      // ignore cleanup errors
    }
  }

  /** Builds a stable string like "AGENT,USER" from the user's roles; used to key role-specific caches. */
  private userRolesKey(user: User) {
    return (user.roles ?? [])
      .map((role) => role.name)
      .filter(Boolean)
      .sort()
      .join(',');
  }

  /** Clears the cached public (landing page) ticket lists. */
  private invalidatePublicTicketCache() {
    this.cache.delByPrefix('public:tickets:');
  }

  /** Clears cached admin dashboard statistics. */
  private invalidateAdminStatsCache() {
    this.cache.delByPrefix('admin:stats:');
  }

  /** Clears cached "my tickets" lists, for one user or (without an id) for everyone. */
  private invalidateUserTicketCaches(userId?: string) {
    if (userId) {
      this.cache.delByPrefix(`user:tickets:userId=${userId}:`);
      return;
    }
    this.cache.delByPrefix('user:tickets:');
  }

  /** Clears cached agent ticket lists, for one agent or (without an id) for all agents. */
  private invalidateAgentTicketCaches(userId?: string) {
    if (userId) {
      this.cache.delByPrefix(`agent:tickets:userId=${userId}:`);
      return;
    }
    this.cache.delByPrefix('agent:tickets:');
  }

  /** Clears the cached chat messages of one ticket. */
  private invalidateTicketMessageCaches(ticketId: number) {
    this.cache.delByPrefix(`ticket:messages:${ticketId}:`);
  }

  /**
   * Clears every cache a ticket change can affect: public list, admin stats, agent lists,
   * the given users' lists (or all users if none are given) and that ticket's messages.
   */
  private invalidateTicketCaches(ticketId?: number, userIds: Array<string | undefined> = []) {
    this.invalidatePublicTicketCache();
    this.invalidateAdminStatsCache();
    this.invalidateAgentTicketCaches();
    if (userIds.length) {
      for (const userId of userIds) {
        if (userId) this.invalidateUserTicketCaches(userId);
      }
    } else {
      this.invalidateUserTicketCaches();
    }
    if (ticketId) {
      this.invalidateTicketMessageCaches(ticketId);
    }
  }

  /** Turns user input into a valid page number (a whole number >= 1), else the fallback. */
  private normalizePage(value: unknown, fallback: number) {
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback;
  }

  /** Turns user input into a valid page size: whole number between 1 and `max`, else the fallback. */
  private normalizeLimit(value: unknown, fallback: number, max: number) {
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
    return Math.min(max, Math.floor(parsed));
  }

  /** Reduces a User to the public-safe fields (id, name, email, avatar); null if no user. */
  private toUserSummary(user: User | null | undefined) {
    if (!user) return null;
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      avatarUrl: user.avatarUrl,
    };
  }

  /**
   * Cleans a tag typed by an agent: trims, drops leading "#", collapses repeated spaces.
   * Returns the display `name` and the lower-case `normalizedName` used for duplicate checks.
   */
  private normalizeTagName(value: unknown) {
    // Cleaned tag text.
    const name = String(value ?? '')
      .trim()
      .replace(/^#+/, '')
      .trim()
      .replace(/\s+/g, ' ');

    return {
      name,
      normalizedName: name.toLowerCase(),
    };
  }

  /** Shapes a tag for the API response, including whether the viewer may delete it (creator or admin). */
  private ticketTagDto(tag: TicketTag, user: User) {
    const isAdmin = hasRole(user, RoleEnum.ADMIN);
    // True when the viewer created the tag or is an admin.
    const canDelete = tag.createdBy?.id === user.id || isAdmin;
    return {
      id: tag.id,
      name: tag.name,
      displayName: `#${tag.name}`,
      createdAt: tag.createdAt,
      createdBy: this.toUserSummary(tag.createdBy),
      canDelete,
    };
  }

  /** Shapes a rating for the API response (null if none). */
  private ticketRatingDto(rating: TicketRating | null | undefined) {
    if (!rating) return null;
    return {
      id: rating.id,
      rating: rating.rating,
      comment: rating.comment,
      createdAt: rating.createdAt,
      updatedAt: rating.updatedAt,
      user: this.toUserSummary(rating.user),
    };
  }

  /** Returns the ticket with its `ratings` array replaced by a single `rating` field (the first one). */
  private ticketWithRating<T extends Ticket>(ticket: T) {
    const { ratings, ...ticketData } = ticket as T & { ratings?: TicketRating[] };
    return {
      ...ticketData,
      rating: this.ticketRatingDto(ratings?.[0]),
    };
  }

  /** Throws 403 unless the user is an AGENT or ADMIN (tags are staff-only). */
  private ensureStaffForTags(user: User) {
    if (!hasAnyRole(user, [RoleEnum.AGENT, RoleEnum.ADMIN])) {
      throw new ForbiddenException('Only staff can access ticket tags');
    }
  }

  /** Shapes a collaborator row for the API response (never marked as primary). */
  private participantDto(participant: TicketParticipant) {
    return {
      id: participant.id,
      agent: this.toUserSummary(participant.agent),
      joinedAt: participant.joinedAt,
      isPrimary: false,
    };
  }

  /**
   * For the given tickets, counts the messages the user has not read yet (messages sent by
   * others after the user's last-read time) and finds the newest message time.
   * Returns a map ticketId -> { unreadMessageCount, hasUnreadMessages, lastMessageAt }.
   */
  private async getUnreadMessageMetaForTickets(user: User, ticketIds: number[]) {
    if (!ticketIds.length) return new Map<number, {
      unreadMessageCount: number;
      hasUnreadMessages: boolean;
      lastMessageAt: Date | null;
    }>();

    // One raw row per ticket that has unread messages.
    const rows = await this.messages
      .createQueryBuilder('message')
      .innerJoin('message.ticket', 'ticket')
      .innerJoin('message.sender', 'sender')
      .leftJoin(
        TicketReadState,
        'readState',
        'readState.Ticket_ID = ticket.Ticket_ID AND readState.User_ID = :userId',
        { userId: user.id },
      )
      .select('ticket.Ticket_ID', 'ticketId')
      .addSelect('COUNT(message.Message_ID)', 'unreadCount')
      .addSelect('MAX(message.Created_at)', 'lastMessageAt')
      .where('ticket.Ticket_ID IN (:...ticketIds)', { ticketIds })
      .andWhere('sender.id != :userId', { userId: user.id })
      .andWhere('(readState.Last_Read_At IS NULL OR message.Created_at > readState.Last_Read_At)')
      .groupBy('ticket.Ticket_ID')
      .getRawMany<{
        ticketId: string | number;
        unreadCount: string;
        lastMessageAt: Date | string | null;
      }>();

    // Result lookup: ticketId -> unread info (tickets with no unread messages are absent).
    const map = new Map<number, {
      unreadMessageCount: number;
      hasUnreadMessages: boolean;
      lastMessageAt: Date | null;
    }>();

    for (const row of rows) {
      const ticketId = Number(row.ticketId);
      const unreadMessageCount = Number(row.unreadCount) || 0;
      map.set(ticketId, {
        unreadMessageCount,
        hasUnreadMessages: unreadMessageCount > 0,
        lastMessageAt: row.lastMessageAt ? new Date(row.lastMessageAt) : null,
      });
    }

    return map;
  }

  /** Adds unreadMessageCount / hasUnreadMessages / lastMessageAt (and the single `rating`) to each ticket. */
  private async attachUnreadCountsToTickets<T extends Ticket>(user: User, tickets: T[]) {
    // ticketId -> unread info for the viewing user.
    const unreadMap = await this.getUnreadMessageMetaForTickets(
      user,
      tickets.map((ticket) => ticket.id),
    );

    return tickets.map((ticket) => {
      const unread = unreadMap.get(ticket.id);
      return {
        ...this.ticketWithRating(ticket),
        unreadMessageCount: unread?.unreadMessageCount ?? 0,
        hasUnreadMessages: unread?.hasUnreadMessages ?? false,
        lastMessageAt: unread?.lastMessageAt ?? null,
      };
    });
  }

  /** Lists metadata + download URL of every image of a ticket, after checking the user may view it. */
  async getAllImagesFor(user: User, id: number) {
    // Ticket with the relations needed for the permission check.
    const t = await this.repo.findOne({
      where: { id },
      relations: ['images', 'createdBy', 'assignedTo', 'participants', 'participants.agent'],
    });

    if (!t) throw new NotFoundException('Ticket not found');

    if (!canAccessTicket(user, t)) {
      throw new ForbiddenException('Not your ticket or You are not staff');
    }

    // return lightweight DTOs with file paths (no base64 to avoid overload)
    return (t.images ?? []).map((img) => ({
      id: img.id,
      filename: img.filename,
      mimeType: img.mimeType,
      size: img.size,
      path: this.relativePath(img.path || undefined),
      url: `/tickets/${t.id}/images/${img.id}`,
    }));
  }

  /** Lists image records (oldest first) of a ticket the user may view. */
  async listImagesFor(user: User, ticketId: number) {
    const ticket = await this.findOneFor(user, ticketId);

    return this.images.find({
      where: { ticket: { id: ticket.id } },
      order: { createdAt: 'ASC' },
      select: {
        id: true,
        filename: true,
        size: true,
        mimeType: true,
        path: true,
      },
    });
  }

  /** Returns one image record of a ticket the user may view; 404 if it is not part of that ticket. */
  async getImageFor(user: User, ticketId: number, imageId: string) {
    // Loading through findOneFor performs the access check.
    const ticket = await this.findOneFor(user, ticketId);

    const img = await this.images.findOne({
      where: {
        id: imageId,
        ticket: { id: ticket.id },
      },
    });

    if (!img) throw new NotFoundException('Image not found');

    return img;
  }

  /**
   * Creates a ticket (status OPEN) owned by `creator`, stores any uploaded pictures,
   * then notifies agents by e-mail and Telegram (notification failures are ignored)
   * and clears related caches.
   */
  async create(
    dto: CreateTicketDto,
    creator: User,
    files?: Express.Multer.File[],
  ) {
    // New, not yet saved ticket.
    const t = this.repo.create({
      title: dto.title,
      detail: dto.detail,
      tel: dto.telephone ?? null,
      createdBy: creator,
      status: TicketStatus.OPEN,
    });
    // Ticket after saving (now has its id).
    const savedTicket = await this.repo.save(t);

    if (files?.length) {
      // One image record per uploaded file.
      const imgs = files.map((f) =>
        this.images.create({
          ticket: savedTicket,
          filename: f.originalname,
          mimeType: f.mimetype,
          size: f.size,
          path: f.path,
          data: null,
        }),
      );
      await this.images.save(imgs);
      savedTicket.images = imgs;
    }
    await this.notifyAgentsAboutNewTicket(savedTicket);
    try {
      await this.telegramNotify.notifyNewTicket(savedTicket);
    } catch {
      // ignore notify errors
    }
    this.invalidateTicketCaches(savedTicket.id, [creator.id]);
    return savedTicket;
  }
  
  /** E-mails every user with the AGENT role about a new ticket. */
  private async notifyAgentsAboutNewTicket(ticket: Ticket) {
    // All agent accounts.
    const agents = await this.users
      .createQueryBuilder('u')
      .innerJoin('u.roles', 'r')
      .where('r.name = :role', { role: RoleEnum.AGENT })
      .getMany();

    // Their non-empty e-mail addresses.
    const emails = agents.map((a) => a.email).filter((e): e is string => !!e);
    if (!emails.length) return;

    await this.email.notifyAgentsNewTicket(emails, ticket);
  }
  
  /**
   * Public queue (no login): all OPEN/IN_PROGRESS tickets plus tickets resolved TODAY,
   * newest first, with only safe fields (no requester info, phone or files).
   * Cached for 20 seconds. `limit` is capped at 100.
   */
  async findAllPublicPost(opts?: { page?: number; limit?: number }) {
  // 1-based page number.
  const page = Math.max(1, opts?.page ?? 1);
  // Page size, between 1 and 100.
  const limit = Math.min(100, Math.max(1, opts?.limit ?? 20));
  // Cache entry name for this page/size.
  const cacheKey = `public:tickets:page=${page}:limit=${limit}`;

  return this.cache.remember(cacheKey, 20, async () => {

  // 🕒 today range [start, end)
  // `start` = today 00:00, `end` = tomorrow 00:00 (exclusive); used to show tickets resolved today.
  const start = new Date();
  start.setHours(0, 0, 0, 0);

  const end = new Date(start);
  end.setDate(end.getDate() + 1); // exclusive next day

  // Query selecting only the public columns.
  const qb = this.repo
    .createQueryBuilder('t')
    .select([
      't.id',
      't.title',
      't.detail',
      't.status',
      't.createdAt',
      't.updatedAt',
      't.resolvedAt',
    ])
    // OPEN + IN_PROGRESS → always show
    .where('t.status IN (:...active)', {
      active: [TicketStatus.OPEN, TicketStatus.IN_PROGRESS],
    })
    // OR RESOLVED but only if resolvedAt is today
    .orWhere(
      `t.status = :resolved
       AND t.resolvedAt IS NOT NULL
       AND t.resolvedAt >= :start
       AND t.resolvedAt < :end`,
      {
        resolved: TicketStatus.RESOLVED,
        start,
        end,
      },
    )
    .orderBy('t.createdAt', 'DESC')
    .take(limit)
    .skip((page - 1) * limit);

  // Tickets of this page, and the total count over all pages.
  const [items, total] = await qb.getManyAndCount();

  return {
    items: items.map(item => ({
      id: item.id,
      title: item.title,
      detail: item.detail,
      status: item.status,
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
      resolvedAt: item.resolvedAt,
    })),
    total, page, limit,
  };
  });

}
/*Note it not use anymore because it was GET. it will slow that facth data*/
  /** GET variant of the public list; simply delegates to findAllPublicPost. */
  async findAllPublic(opts?: { page?: number; limit?: number }) { return this.findAllPublicPost(opts); }
/**
 * Lists only the tickets the user created (newest first), with assignee, collaborators,
 * rating and unread-message info. Cached for 10 seconds per user/page.
 */
async findAllMine(user: User, opts?: { page?: number; limit?: number }) {
  // 1-based page number.
  const page = Math.max(1, opts?.page ?? 1);
  // Page size, between 1 and 100.
  const limit = Math.min(100, Math.max(1, opts?.limit ?? 20));
  // Cache entry name for this user/page/size.
  const cacheKey = `user:tickets:userId=${user.id}:page=${page}:limit=${limit}`;

  return this.cache.remember(cacheKey, 10, async () => {
  const [items, total] = await this.repo.findAndCount({
    where: { createdBy: { id: user.id } },   // 👈 always only the owner
    order: { createdAt: 'DESC' },
    take: limit,
    skip: (page - 1) * limit,
    relations: [
      'assignedTo',
      'createdBy',
      'lastStatusChangedBy',
      'participants',
      'participants.agent',
      'ratings',
    ],
  });

  return {
    items: await this.attachUnreadCountsToTickets(user, items),
    total,
    page,
    limit,
  };
  });
  } 


  /** Paginated ticket list: staff (AGENT/ADMIN) see every ticket, a normal user only their own. Not cached. */
  async findAllFor(user: User, opts?: { page?: number; limit?: number }) {
    // 1-based page number.
    const page = Math.max(1, opts?.page ?? 1);
    // Page size, between 1 and 100.
    const limit = Math.min(100, Math.max(1, opts?.limit ?? 20));

    // True for agents and admins.
    const isStaff = hasAnyRole(user, [RoleEnum.AGENT, RoleEnum.ADMIN]);

    // Query condition: none for staff, "created by me" for everyone else.
    const where: FindOptionsWhere<Ticket> | {} = isStaff
      ? {}
      : { createdBy: { id: user.id } };

    const [items, total] = await this.repo.findAndCount({
      where,
      order: { createdAt: 'DESC' },
      take: limit,
      skip: (page - 1) * limit,
      relations: [
        'assignedTo',
        'createdBy',
        'lastStatusChangedBy',
        'participants',
        'participants.agent',
        'ratings',
        'ratings.user',
      ],
    });

    return {
      items: await this.attachUnreadCountsToTickets(user, items),
      total,
      page,
      limit,
    };
  }

  /**
   * Turns the requested filter name(s) into a de-duplicated list. "ACTIVE" expands to
   * OPEN + IN_PROGRESS; "ALL" / undefined mean no filtering.
   */
  private normalizeFilters(filters?: TicketFilterName | TicketFilterName[]) {
    // Filters as an array (input may be a single value, an array or empty).
    const rawFilters = Array.isArray(filters) ? filters : filters ? [filters] : [];
    // Result set (a Set avoids duplicates).
    const normalized = new Set<TicketFilterName>();

    for (const filter of rawFilters) {
      switch (filter) {
        case 'ACTIVE':
          normalized.add('OPEN');
          normalized.add('IN_PROGRESS');
          break;
        case 'FINISHED_BY_ME':
          normalized.add('FINISHED_BY_ME');
          break;
        case 'COMMIT':
          normalized.add('COMMIT');
          break;
        case 'IN_PROGRESS_BY_ME':
          normalized.add('IN_PROGRESS_BY_ME');
          break;
        case 'ALL':
        case undefined:
          break;
        default:
          normalized.add(filter);
          break;
      }
    }

    return [...normalized];
  }

  /**
   * Adds the chosen filters to a query builder, combined with OR:
   *  OPEN / IN_PROGRESS / RESOLVED  - by status
   *  COMMIT / IN_PROGRESS_BY_ME     - in progress and handled by `user` (assigned or active collaborator)
   *  FINISHED_BY_ME                 - resolved and last status change made by `user`
   * Filters that need a user match nothing (1 = 0) when no user is given.
   */
  private applyFilters(qb: any, filters: TicketFilterName[], user?: User) {
    const normalized = this.normalizeFilters(filters);
    if (!normalized.length) return;

    // SQL conditions, one per filter; joined with OR.
    const clauses: string[] = [];
    // Named parameter values for those conditions.
    const params: Record<string, any> = {};
    // Makes each parameter name unique so filters never overwrite each other.
    let paramCounter = 0;

    if (normalized.includes('OPEN')) {
      const key = `openStatus${paramCounter++}`;
      clauses.push(`t.status = :${key}`);
      params[key] = TicketStatus.OPEN;
    }

    if (normalized.includes('IN_PROGRESS')) {
      const key = `inProgressStatus${paramCounter++}`;
      clauses.push(`t.status = :${key}`);
      params[key] = TicketStatus.IN_PROGRESS;
    }

    if (normalized.includes('RESOLVED')) {
      const key = `resolvedStatus${paramCounter++}`;
      clauses.push(`t.status = :${key}`);
      params[key] = TicketStatus.RESOLVED;
    }

    if (normalized.includes('COMMIT')) {
      if (user?.id) {
        const statusKey = `commitStatus${paramCounter}`;
        const userKey = `commitUser${paramCounter}`;
        paramCounter++;
        clauses.push(
          `(t.status = :${statusKey} AND (assignedTo.id = :${userKey} OR (participantAgent.id = :${userKey} AND participants.isActive = true)))`,
        );
        params[statusKey] = TicketStatus.IN_PROGRESS;
        params[userKey] = user.id;
      } else {
        clauses.push('1 = 0');
      }
    }

    if (normalized.includes('IN_PROGRESS_BY_ME')) {
      if (user?.id) {
        const statusKey = `inProgressByMeStatus${paramCounter}`;
        const userKey = `inProgressByMeUser${paramCounter}`;
        paramCounter++;
        clauses.push(
          `(t.status = :${statusKey} AND (assignedTo.id = :${userKey} OR (participantAgent.id = :${userKey} AND participants.isActive = true)))`,
        );
        params[statusKey] = TicketStatus.IN_PROGRESS;
        params[userKey] = user.id;
      } else {
        clauses.push('1 = 0');
      }
    }

    if (normalized.includes('FINISHED_BY_ME')) {
      if (user?.id) {
        const statusKey = `finishedByMeStatus${paramCounter}`;
        const userKey = `finishedByMeUser${paramCounter}`;
        paramCounter++;
        clauses.push(
          `(t.status = :${statusKey} AND lastStatusChangedBy.id = :${userKey})`,
        );
        params[statusKey] = TicketStatus.RESOLVED;
        params[userKey] = user.id;
      } else {
        clauses.push('1 = 0');
      }
    }

    if (clauses.length > 0) {
      qb.andWhere(`(${clauses.join(' OR ')})`, params);
    }
  }

  /**
   * Adds a text search to a query builder. A search starting with "#" (staff only) matches tags;
   * otherwise it matches title, detail, requester/assignee name or e-mail, phone digits and ticket number.
   */
  private applySearch(qb: any, search?: string, opts: { allowTagSearch?: boolean } = {}) {
    if (!search) return;
    // Trimmed search text.
    const s = search.trim();
    if (!s) return;

    if (opts.allowTagSearch && s.startsWith('#')) {
      // Tag text without the leading "#", lower-cased.
      const tagKeyword = s.replace(/^#+/, '').trim().toLowerCase();
      if (!tagKeyword) return;

      if (typeof qb.distinct === 'function') {
        qb.distinct(true);
      }
      qb.leftJoin('t.tags', 'searchTags');
      qb.andWhere('LOWER(searchTags.normalizedName) LIKE :tagSearch', {
        tagSearch: `%${tagKeyword}%`,
      });
      return;
    }

    // Ticket number if the search is all digits, else null.
    const numericId = /^\d+$/.test(s) ? Number(s) : null;
    // SQL LIKE pattern for a case-insensitive "contains" search.
    const like = `%${s.toLowerCase()}%`;
    // Only the digits of the search, to compare with phone numbers.
    const digits = s.replace(/\D/g, '');
    // Columns to search; OR-ed together below.
    const clauses = [
      'LOWER(t.title) LIKE :like',
      'LOWER(t.detail) LIKE :like',
      'LOWER(createdBy.name) LIKE :like',
      'LOWER(createdBy.email) LIKE :like',
      'LOWER(assignedTo.name) LIKE :like',
      'LOWER(assignedTo.email) LIKE :like',
    ];
    // Named parameter values for the clauses.
    const params: Record<string, string | number> = { like };

    if (digits) {
      clauses.push('t.tel LIKE :tel');
      params.tel = `%${digits}%`;
    }

    if (numericId !== null) {
      clauses.push('t.id = :tid');
      params.tid = numericId;
    }

    qb.andWhere(`(${clauses.join(' OR ')})`, params);
  }
  
  /**
   * Main ticket list used by the dashboards: applies search + status filters with paging, and also
   * returns a `counts` object (how many tickets each filter tab would show). Staff see all tickets;
   * other users only their own. Cached for 10 seconds per user and request.
   */
  async filterFor(user: User, dto: FilterTicketDto) {
    // 1-based page number.
    const page = Math.max(1, dto.page ?? 1);
    // Page size, between 1 and 100.
    const limit = Math.min(100, Math.max(1, dto.limit ?? 20));
    // Normalised filter names (supports both `filters` array and legacy single `filter`).
    const filters = this.normalizeFilters(
      dto.filters?.length ? dto.filters : dto.filter,
    );
    // Free-text search from the UI.
    const search = dto.search;
    // Cache entry name made from the user, their roles and the request.
    const cacheKey = `agent:tickets:userId=${user.id}:roles=${this.cache.stableHash(
      this.userRolesKey(user),
    )}:payload=${this.cache.stableHash({ filters, search, page, limit })}`;

    return this.cache.remember(cacheKey, 10, async () => {
    const isStaff = hasAnyRole(user, [RoleEnum.AGENT, RoleEnum.ADMIN]);

    // Base query: tickets with their people and ratings, newest first (shared by items and counts).
    const baseQb = this.repo
      .createQueryBuilder('t')
      .leftJoinAndSelect('t.assignedTo', 'assignedTo')
      .leftJoinAndSelect('t.createdBy', 'createdBy')
      .leftJoinAndSelect('t.participants', 'participants')
      .leftJoinAndSelect('participants.agent', 'participantAgent')
      .leftJoinAndSelect('t.ratings', 'ratings')
      .leftJoinAndSelect('ratings.user', 'ratingUser')
      .leftJoin('t.lastStatusChangedBy', 'lastStatusChangedBy')
      .orderBy('t.createdAt', 'DESC');

    if (!isStaff) {
      baseQb.andWhere('createdBy.id = :uid', { uid: user.id });
    }

    // apply search once to base query
    this.applySearch(baseQb, search, { allowTagSearch: isStaff });

    // items query = base + selected filter
    // Query for the visible page (base + filters).
    const itemsQb = baseQb.clone();
    this.applyFilters(itemsQb, filters, user);
    const [items, total] = await itemsQb
      .take(limit)
      .skip((page - 1) * limit)
      .getManyAndCount();

    // counts: always start from base (search + scope), then apply each filter
    // Counts the tickets matching one filter (same search and scope as the list).
    const countFor = async (f: TicketFilterName) => {
      const qb = this.repo
        .createQueryBuilder('t')
        .leftJoinAndSelect('t.assignedTo', 'assignedTo')
        .leftJoinAndSelect('t.createdBy', 'createdBy')
        .leftJoinAndSelect('t.participants', 'participants')
        .leftJoinAndSelect('participants.agent', 'participantAgent')
        .leftJoin('t.lastStatusChangedBy', 'lastStatusChangedBy');
      
      if (!isStaff) {
        qb.andWhere('createdBy.id = :uid', { uid: user.id });
      }
      
      this.applySearch(qb, search, { allowTagSearch: isStaff });
      this.applyFilters(qb, [f], user);
      return qb.getCount();
    };

    // Counts for every tab, fetched in parallel.
    const [active, open, inProgress, resolved, finishedByMe, commit, inProgressByMe, all] = await Promise.all([
      countFor('ACTIVE'),
      countFor('OPEN'),
      countFor('IN_PROGRESS'),
      countFor('RESOLVED'),
      countFor('FINISHED_BY_ME'),
      countFor('COMMIT'),
      countFor('IN_PROGRESS_BY_ME'),
      countFor('ALL'),
    ]);

    return {
      items: await this.attachUnreadCountsToTickets(user, items),
      total,
      page,
      limit,
      counts: { active, open, inProgress, resolved, finishedByMe, commit, inProgressByMe, all },
    };
    });
  }


  /** Loads one ticket with its people, images and rating; 404 if missing, 403 if the user may not view it. */
  async findOneFor(user: User, id: number) {
    // Ticket with all relations needed for display and permission checks.
    const t = await this.repo.findOne({
      where: { id },
      relations: [
        'createdBy',
        'assignedTo',
        'images',
        'lastStatusChangedBy',
        'participants',
        'participants.agent',
        'ratings',
        'ratings.user',
      ],
    });
    if (!t) throw new NotFoundException('Ticket not found');

    if (!canAccessTicket(user, t)) {
      throw new ForbiddenException('Not your ticket');
    }
    return this.ticketWithRating(t);
  }

  /** Returns the ticket's rating (or null) if the user may view the ticket. */
  async getRatingFor(user: User, id: number) {
    const ticket = await this.repo.findOne({
      where: { id },
      relations: [
        'createdBy',
        'assignedTo',
        'participants',
        'participants.agent',
        'ratings',
        'ratings.user',
      ],
    });

    if (!ticket) throw new NotFoundException('Ticket not found');
    if (!canAccessTicket(user, ticket)) {
      throw new ForbiddenException('Not your ticket');
    }

    return this.ticketRatingDto(ticket.ratings?.[0]);
  }

  /**
   * Creates or updates the rating of a ticket. Only the ticket owner may rate, only after the
   * ticket is RESOLVED, and the score must be a whole number from 1 to 5.
   */
  async upsertRatingFor(user: User, id: number, dto: UpsertTicketRatingDto) {
    const ticket = await this.repo.findOne({
      where: { id },
      relations: ['createdBy'],
    });

    if (!ticket) throw new NotFoundException('Ticket not found');
    if (ticket.createdBy?.id !== user.id) {
      throw new ForbiddenException('Only the ticket owner can rate this ticket');
    }
    if (ticket.status !== TicketStatus.RESOLVED) {
      throw new BadRequestException('Ticket must be RESOLVED before rating');
    }

    // Validated star score.
    const ratingValue = Number(dto.rating);
    if (!Number.isInteger(ratingValue) || ratingValue < 1 || ratingValue > 5) {
      throw new BadRequestException('Rating must be between 1 and 5');
    }

    // Trimmed comment, or null when empty.
    const comment = dto.comment?.trim() || null;
    // The user's earlier rating for this ticket, if any (then it is updated instead of duplicated).
    const existing = await this.ratings.findOne({
      where: {
        ticket: { id: ticket.id },
        user: { id: user.id },
      },
    });

    // Saved rating row.
    const saved = await this.ratings.save(
      existing
        ? {
            ...existing,
            rating: ratingValue,
            comment,
          }
        : this.ratings.create({
            ticket,
            user,
            rating: ratingValue,
            comment,
          }),
    );

    // Saved rating reloaded together with the user (for the response).
    const withUser = await this.ratings.findOne({
      where: { id: saved.id },
      relations: ['user'],
    });

    this.invalidateTicketCaches(ticket.id, [ticket.createdBy?.id, user.id]);
    return this.ticketRatingDto(withUser ?? saved);
  }

  /**
   * Edits a ticket's title, detail and phone. If new pictures are uploaded they REPLACE the old
   * ones (old files are deleted from disk). Allowed for the owner, assigned agent, collaborators and admin.
   */
  async updateFor(
    user: User,
    id: number,
    dto: UpdateTicketDto,
    files?: Express.Multer.File[],
  ) {
    // Ticket with the relations needed for the permission check.
    const t = await this.repo.findOne({
      where: { id },
      relations: ['createdBy', 'images', 'assignedTo', 'participants', 'participants.agent'],
    });
    if (!t) throw new NotFoundException('Ticket not found');

    if (!canActOnTicket(user, t)) throw new ForbiddenException();

    if (dto.title !== undefined) t.title = dto.title;
    if (dto.detail !== undefined) t.detail = dto.detail;
    if (dto.telephone !== undefined) t.tel = dto.telephone ?? null;

    if (files && files.length) {
      if (t.images?.length) {
        for (const img of t.images) {
          this.deleteFileIfExists(img.path);
        }
        await this.images.remove(t.images);
      }

      // New image records for the uploaded files.
      const imgs = files.map((f) =>
        this.images.create({
          ticket: t,
          filename: f.originalname,
          mimeType: f.mimetype,
          size: f.size,
          path: f.path,
          data: null,
        }),
      );
      await this.images.save(imgs);
      t.images = imgs;
    }

    // Ticket after saving.
    const saved = await this.repo.save(t);
    this.invalidateTicketCaches(saved.id, [t.createdBy?.id, user.id]);
    return saved;
  }

  /**
   * Assigns (or reassigns) the primary agent. Allowed for an admin, the current assigned agent,
   * or any agent claiming an OPEN unassigned ticket for themselves. The new assignee must have the AGENT role.
   */
  async assign(id: number, dto: AssignTicketDto, actor: User) {
    const t = await this.repo.findOne({ where: { id }, relations: ['assignedTo'] });
    if (!t) throw new NotFoundException('Ticket not found');
    // The caller is an admin.
    const admin = hasRole(actor, RoleEnum.ADMIN);
    // The caller is already the assigned agent.
    const primary = isTicketAssignedAgent(actor, t);
    // The caller is claiming an open, unassigned ticket for themselves.
    const selfClaim = !t.assignedTo && t.status === TicketStatus.OPEN && dto.userId === actor.id;
    if (!admin && !(hasRole(actor, RoleEnum.AGENT) && (primary || selfClaim))) {
      throw new ForbiddenException('Only the assigned agent or admin can reassign a ticket');
    }

    if (!dto.userId) throw new NotFoundException('userId is required');
    // The user to assign (loaded with roles to verify they are an agent).
    const assignee = await this.users.findOne({ where: { id: dto.userId }, relations: ['roles'] });
    if (!assignee) throw new NotFoundException('Assignee not found');
    if (!hasRole(assignee, RoleEnum.AGENT)) throw new BadRequestException('Assignee must have AGENT role');

    t.assignedTo = assignee;
    // Ticket after saving.
    const saved = await this.repo.save(t);
    this.invalidateTicketCaches(saved.id, [assignee.id]);
    return saved;
  }

  /**
   * Self-join is disabled: always responds 403 with a Thai message telling the agent to ask the
   * ticket's assigned agent to add them (see addAgentsToTicket).
   */
  async joinTicket(ticketId: number, user: User) {
    const ticket = await this.repo.findOne({
      where: { id: ticketId },
      relations: ['assignedTo', 'participants', 'participants.agent'],
    });

    if (!ticket) throw new NotFoundException('Ticket not found');

    if (!hasAnyRole(user, [RoleEnum.AGENT, RoleEnum.ADMIN])) {
      throw new ForbiddenException('Only staff can access this action');
    }

    throw new ForbiddenException(
      'ไม่สามารถเข้าร่วม Ticket ได้ด้วยตนเอง กรุณาให้ Agent เจ้าของ Ticket เพิ่มชื่อของคุณ',
    );
  }

  /**
   * Adds one or more agents as collaborators. Only the primary assigned agent may do this, and not
   * on a RESOLVED ticket. Re-activates an agent who previously left. Rejects non-agents and duplicates.
   */
  async addAgentsToTicket(ticketId: number, user: User, dto: AddTicketAgentsDto) {
    // All requested agent ids (single `agentId` and/or list `agentIds`).
    const agentIds = [
      ...(dto.agentId ? [dto.agentId] : []),
      ...(dto.agentIds ?? []),
    ].filter(Boolean);

    if (!agentIds.length) {
      throw new BadRequestException('agentId or agentIds is required');
    }

    // Same ids without duplicates.
    const uniqueAgentIds = [...new Set(agentIds)];

    const ticket = await this.repo.findOne({
      where: { id: ticketId },
      relations: ['assignedTo', 'participants', 'participants.agent'],
    });

    if (!ticket) throw new NotFoundException('Ticket not found');

    if (!canManageTicketParticipants(user, ticket)) {
      throw new ForbiddenException('Only the primary assigned agent can add collaborators');
    }

    if (!ticketAllowsAddingParticipants(ticket)) {
      throw new BadRequestException('Cannot add collaborators to a resolved ticket');
    }

    // Collaborators added by this call (returned to the client).
    const added: Array<ReturnType<TicketService['participantDto']>> = [];

    for (const agentId of uniqueAgentIds) {
      if (ticket.assignedTo?.id === agentId) {
        throw new BadRequestException('Primary assigned agent is already responsible for this ticket');
      }

      // The user being added (loaded with roles to verify the AGENT role).
      const agent = await this.usersRepo.findOne({
        where: { id: agentId },
        relations: ['roles'],
      });

      if (!agent) {
        throw new NotFoundException(`Agent not found: ${agentId}`);
      }

      if (!userHasAgentRole(agent)) {
        throw new BadRequestException('Only users with AGENT role can be added as collaborators');
      }

      // An earlier participation row for this agent (active or previously removed).
      const existing = (ticket.participants ?? []).find(
        (participant) => participant.agent?.id === agentId,
      );

      if (existing?.isActive) {
        throw new ConflictException('Agent is already an active collaborator on this ticket');
      }

      // The saved participation row.
      let participant: TicketParticipant;
      if (existing) {
        existing.isActive = true;
        existing.joinedBy = user;
        existing.joinedAt = new Date();
        participant = await this.participants.save(existing);
      } else {
        participant = await this.participants.save(
          this.participants.create({
            ticket,
            agent,
            joinedBy: user,
            joinedAt: new Date(),
            isActive: true,
          }),
        );
      }

      participant.agent = agent;
      added.push(this.participantDto(participant));
      this.invalidateTicketCaches(ticket.id, [agentId, user.id]);
    }

    return {
      success: true,
      added,
    };
  }

  /**
   * Removes a collaborator (soft: marks the row inactive). Only the primary assigned agent may do it,
   * and the primary agent itself cannot be removed.
   */
  async removeAgentFromTicket(ticketId: number, user: User, agentId: string) {
    const ticket = await this.repo.findOne({
      where: { id: ticketId },
      relations: ['assignedTo'],
    });

    if (!ticket) throw new NotFoundException('Ticket not found');

    if (!canManageTicketParticipants(user, ticket)) {
      throw new ForbiddenException('Only the primary assigned agent can remove collaborators');
    }

    if (ticket.assignedTo?.id === agentId) {
      throw new BadRequestException('Primary assigned agent cannot be removed');
    }

    // The agent's active collaborator row.
    const participant = await this.participants.findOne({
      where: {
        ticket: { id: ticket.id },
        agent: { id: agentId },
        isActive: true,
      },
      relations: ['agent'],
    });

    if (!participant) {
      throw new NotFoundException('Collaborator not found on this ticket');
    }

    participant.isActive = false;
    await this.participants.save(participant);
    this.invalidateTicketCaches(ticket.id, [agentId, user.id]);

    return {
      success: true,
      message: 'Collaborator removed successfully',
    };
  }

  /**
   * The calling collaborator leaves a ticket (row marked inactive). The primary assigned agent cannot leave,
   * and a caller cannot remove somebody else this way. Leaving when not a participant is a harmless success.
   */
  async leaveTicket(ticketId: number, user: User, dto: LeaveTicketDto = {}) {
    const ticket = await this.repo.findOne({
      where: { id: ticketId },
      relations: ['assignedTo'],
    });

    if (!ticket) throw new NotFoundException('Ticket not found');

    if (dto.agentId && dto.agentId !== user.id) {
      throw new ForbiddenException('Only the primary assigned agent can remove another collaborator');
    }

    // The agent who is leaving (always the caller).
    const targetAgentId = user.id;

    if (ticket.assignedTo?.id === targetAgentId) {
      throw new BadRequestException('Primary assigned agent cannot leave');
    }

    // The caller's active collaborator row, if any.
    const participant = await this.participants.findOne({
      where: {
        ticket: { id: ticket.id },
        agent: { id: targetAgentId },
        isActive: true,
      },
      relations: ['agent'],
    });

    if (!participant) {
      this.invalidateTicketCaches(ticket.id, [targetAgentId]);
      return {
        success: true,
        message: 'Agent is not an active participant',
      };
    }

    participant.isActive = false;
    await this.participants.save(participant);
    this.invalidateTicketCaches(ticket.id, [targetAgentId]);

    return {
      success: true,
      message: 'Left ticket successfully',
    };
  }

  /** Paginated list of active collaborators plus the primary agent, for users who may view the ticket. */
  async listParticipantsForTicket(
    user: User,
    ticketId: number,
    dto: ListTicketParticipantsDto = {},
  ) {
    // Ticket with the relations needed for the permission check.
    const ticket = await this.repo.findOne({
      where: { id: ticketId },
      relations: [
        'createdBy',
        'assignedTo',
        'participants',
        'participants.agent',
      ],
    });

    if (!ticket) throw new NotFoundException('Ticket not found');

    if (!canAccessTicket(user, ticket)) {
      throw new ForbiddenException('Not your ticket');
    }

    // Validated page number and page size (default 50, max 100).
    const page = this.normalizePage(dto.page, 1);
    const limit = this.normalizeLimit(dto.limit, 50, 100);
    const [items, total] = await this.participants.findAndCount({
      where: {
        ticket: { id: ticket.id },
        isActive: true,
      },
      relations: ['agent'],
      order: { joinedAt: 'ASC' },
      take: limit,
      skip: (page - 1) * limit,
    });

    return {
      items: items.map((participant) => this.participantDto(participant)),
      primaryAgent: this.toUserSummary(ticket.assignedTo),
      page,
      limit,
      total,
      totalPages: total > 0 ? Math.ceil(total / limit) : 0,
    };
  }

  /** Paginated list of a ticket's tags (oldest first). Staff only. */
  async listTagsForTicket(
    user: User,
    ticketId: number,
    dto: ListTicketTagsDto = {},
  ) {
    this.ensureStaffForTags(user);
    // Loading through findOneFor performs the access check.
    const ticket = await this.findOneFor(user, ticketId);
    // Validated page number and page size (default 50, max 100).
    const page = this.normalizePage(dto.page, 1);
    const limit = this.normalizeLimit(dto.limit, 50, 100);

    const [items, total] = await this.tags.findAndCount({
      where: { ticket: { id: ticket.id } },
      relations: ['createdBy'],
      order: { createdAt: 'ASC' },
      take: limit,
      skip: (page - 1) * limit,
    });

    return {
      items: items.map((tag) => this.ticketTagDto(tag, user)),
      page,
      limit,
      total,
      totalPages: total > 0 ? Math.ceil(total / limit) : 0,
    };
  }

  /**
   * Adds a tag to a ticket (staff who may act on the ticket). The text is cleaned and limited to 80 characters;
   * a duplicate (ignoring case) returns the existing tag instead of creating another.
   */
  async createTagForTicket(user: User, ticketId: number, dto: CreateTicketTagDto) {
    this.ensureStaffForTags(user);
    const ticket = await this.findOneFor(user, ticketId);
    if (!canActOnTicket(user, ticket)) {
      throw new ForbiddenException('You do not have permission to modify this ticket');
    }
    // Display text and lower-case form of the new tag.
    const { name, normalizedName } = this.normalizeTagName(dto.name);

    if (!name) {
      throw new BadRequestException('Tag name is required');
    }

    if (name.length > 80 || normalizedName.length > 80) {
      throw new BadRequestException('Tag must not exceed 80 characters');
    }

    // An identical tag already on this ticket, if any.
    const existing = await this.tags.findOne({
      where: {
        ticket: { id: ticket.id },
        normalizedName,
      },
      relations: ['createdBy'],
    });

    if (existing) {
      return this.ticketTagDto(existing, user);
    }

    // The newly saved tag.
    const saved = await this.tags.save(
      this.tags.create({
        ticket,
        name,
        normalizedName,
        createdBy: user,
      }),
    );

    // Saved tag reloaded with its creator (for the response).
    const tag = await this.tags.findOne({
      where: { id: saved.id, ticket: { id: ticket.id } },
      relations: ['createdBy'],
    });

    this.invalidateTicketCaches(ticket.id, [ticket.createdBy?.id, user.id]);
    return this.ticketTagDto(tag ?? saved, user);
  }

  /** Deletes a tag. Only the agent who created it or an admin may delete it. */
  async deleteTagForTicket(user: User, ticketId: number, tagId: string) {
    this.ensureStaffForTags(user);
    const ticket = await this.findOneFor(user, ticketId);
    if (!canActOnTicket(user, ticket)) {
      throw new ForbiddenException('You do not have permission to modify this ticket');
    }
    // The tag to delete (must belong to this ticket).
    const tag = await this.tags.findOne({
      where: {
        id: tagId,
        ticket: { id: ticket.id },
      },
      relations: ['createdBy'],
    });

    if (!tag) throw new NotFoundException('Tag not found');

    // Admin can delete any tag for moderation; agents can delete only tags they created.
    if (tag.createdBy?.id !== user.id && !hasRole(user, RoleEnum.ADMIN)) {
      throw new ForbiddenException('Only the tag owner can delete this tag');
    }

    await this.tags.remove(tag);
    this.invalidateTicketCaches(ticket.id, [ticket.createdBy?.id, user.id]);

    return { success: true };
  }

  /**
   * Changes a ticket's status (staff only).
   *  - Leaving OPEN auto-assigns the ticket to the caller if nobody is assigned and records the first-action time.
   *  - Reaching RESOLVED records the resolve time (once).
   *  - If someone is assigned, only an admin, that agent or an active collaborator may change it.
   *  - A ticket can never go back to OPEN.
   * The caller is stored as `lastStatusChangedBy`.
   */
  async changeStatusFor(
    id: number,
    user: User,
    dto: ChangeTicketStatusDto,
  ) {
    // Ticket with the relations needed for the permission check.
    const t = await this.repo.findOne({
      where: { id },
      relations: ['assignedTo', 'participants', 'participants.agent'],
    });

    if (!t) throw new NotFoundException('Ticket not found');
    if (!dto.status) throw new NotFoundException('status is required');

    const isStaff = hasAnyRole(user, [RoleEnum.AGENT, RoleEnum.ADMIN]);
    if (!isStaff) {
      throw new ForbiddenException('Only staff can change status');
    }

    // Status before the change.
    const prevStatus = t.status;
    // Requested new status.
    const nextStatus = dto.status as TicketStatus;
    // Timestamp used for first-action / resolved times.
    const now = new Date();
    // True when the ticket moves from OPEN to another status.
    const isLeavingOpen = prevStatus === TicketStatus.OPEN && nextStatus !== TicketStatus.OPEN;

    if (isLeavingOpen && !t.assignedTo) {
      t.assignedTo = user;
    }

    if (!t.firstInProgressAt && isLeavingOpen) {
      t.firstInProgressAt = now;
    }

    if (!t.resolvedAt && nextStatus === TicketStatus.RESOLVED) {
      t.resolvedAt = now;
    }

    if (t.assignedTo) {
      const canChange =
        hasRole(user, RoleEnum.ADMIN) ||
        isTicketAssignedAgent(user, t) ||
        isTicketParticipant(user, t);
      if (!canChange) {
        throw new ForbiddenException('Only assigned or collaborating agents can change status');
      }
    }

    if (t.status !== 'OPEN' && nextStatus === 'OPEN') {
      throw new ForbiddenException('Cannot move ticket back to OPEN');
    }

    if (isLeavingOpen && !t.assignedTo) {
      t.assignedTo = user;
    }
    t.lastStatusChangedBy = user;

    t.status = nextStatus;
    // Ticket after saving.
    const saved = await this.repo.save(t);
    this.invalidateTicketCaches(saved.id, [saved.assignedTo?.id, user.id]);
    return saved;
  }

  /**
   * Service-level statistics for tickets CREATED in the given year (used by the admin dashboard):
   * average time to first action, average time to resolve, how many were resolved, and what percent
   * were resolved within `thresholdDays` days.
   */
  async getSlaMetricsForYear(
    year: number,
    thresholdDays: number,
  ) {
    // Range [1 Jan of `year`, 1 Jan of next year).
    const start = new Date(year, 0, 1);
    const end = new Date(year + 1, 0, 1);

    // Average seconds between creation and the first IN_PROGRESS.
    const firstActionRow = await this.repo
      .createQueryBuilder('t')
      .select(
        'AVG(TIMESTAMPDIFF(SECOND, t.createdAt, t.firstInProgressAt))',
        'avgSeconds',
      )
      .where('t.createdAt >= :start AND t.createdAt < :end', { start, end })
      .andWhere('t.firstInProgressAt IS NOT NULL')
      .getRawOne<{ avgSeconds: string | null }>();

    // Same value as a number (null when no ticket qualifies).
    const avgFirstActionSeconds = firstActionRow?.avgSeconds
      ? Number(firstActionRow.avgSeconds)
      : null;

    // Average seconds between creation and resolution.
    const resolveRow = await this.repo
      .createQueryBuilder('t')
      .select(
        'AVG(TIMESTAMPDIFF(SECOND, t.createdAt, t.resolvedAt))',
        'avgSeconds',
      )
      .where('t.createdAt >= :start AND t.createdAt < :end', { start, end })
      .andWhere('t.resolvedAt IS NOT NULL')
      .getRawOne<{ avgSeconds: string | null }>();

    // Same value as a number (null when nothing was resolved).
    const avgResolveSeconds = resolveRow?.avgSeconds
      ? Number(resolveRow.avgSeconds)
      : null;

    // Count of tickets of the year that were resolved.
    const totalResolvedRow = await this.repo
      .createQueryBuilder('t')
      .select('COUNT(*)', 'cnt')
      .where('t.createdAt >= :start AND t.createdAt < :end', { start, end })
      .andWhere('t.resolvedAt IS NOT NULL')
      .getRawOne<{ cnt: string }>();

    // Same count as a number.
    const totalResolved = totalResolvedRow ? Number(totalResolvedRow.cnt) : 0;

    // Count of those resolved within the threshold number of days.
    const withinRow = await this.repo
      .createQueryBuilder('t')
      .select('COUNT(*)', 'cnt')
      .where('t.createdAt >= :start AND t.createdAt < :end', { start, end })
      .andWhere('t.resolvedAt IS NOT NULL')
      .andWhere(
        'TIMESTAMPDIFF(DAY, t.createdAt, t.resolvedAt) <= :days',
        { days: thresholdDays },
      )
      .getRawOne<{ cnt: string }>();

    // Same count as a number.
    const resolvedWithin = withinRow ? Number(withinRow.cnt) : 0;

    // Percent resolved within the threshold (null when nothing was resolved).
    const percentWithin =
      totalResolved > 0 ? (resolvedWithin / totalResolved) * 100 : null;

    return {
      year,
      thresholdDays,
      averageTimeToFirstActionSeconds: avgFirstActionSeconds,
      averageTimeToResolveSeconds: avgResolveSeconds,
      totalResolved,
      resolvedWithinThreshold: resolvedWithin,
      percentResolvedWithinThreshold: percentWithin,
    };
  }

  /**
   * Deletes a ticket and its image files. An admin may always; the owner only while the ticket is still
   * OPEN and unassigned.
   */
  async removeFor(user: User, id: number) {
    const t = await this.repo.findOne({
      where: { id },
      relations: ['createdBy', 'assignedTo', 'images', 'repair_form'],
    });
    if (!t) throw new NotFoundException('Ticket not found');

    // The caller is an admin.
    const isAdmin = hasRole(user, RoleEnum.ADMIN);
    // The caller created the ticket.
    const isOwner = t.createdBy.id === user.id;

    if (!isAdmin && !(isOwner && t.status === TicketStatus.OPEN && !t.assignedTo)) {
      throw new ForbiddenException();
    }

    // Signed repair forms are records that must not be destroyed, so their ticket cannot be deleted.
    if (t.repair_form) {
      throw new ConflictException('Ticket นี้มีใบแจ้งซ่อมที่ลงนามแล้ว ไม่สามารถลบได้');
    }

    if (t.images?.length) {
      for (const img of t.images) {
        this.deleteFileIfExists(img.path);
      }
    }

    await this.repo.remove(t);
    this.invalidateTicketCaches(t.id, [t.createdBy?.id, t.assignedTo?.id]);
    return { ok: true };
  }
}
