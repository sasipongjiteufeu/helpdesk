import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as fs from 'fs';
import { Ticket } from './entities/ticket.entity';
import { TicketMessage } from './entities/ticket-message.entity';
import { TicketMessageAttachment } from './entities/ticket-message-attachment.entity';
import { TicketReadState } from './entities/ticket-read-state.entity';
import { User } from 'src/user/entities/user.entity';
import { RoleEnum } from 'src/role/entities/role.enum';
import { hasRole } from 'src/auth/role.utile';
import { CreateTicketMessageDto } from './dto/create-ticket-message.dto';
import { ListTicketMessagesDto } from './dto/list-ticket-messages.dto';
import { ListMessageAttachmentsDto } from './dto/list-message-attachments.dto';
import { canAccessTicket, canActOnTicket } from './ticket-permissions';
import { AppCacheService } from 'src/cache/app-cache.service';

/**
 * Chat inside a ticket: listing, sending and deleting messages, attachment access and read tracking.
 * Anyone who may VIEW the ticket can read; only people who may ACT on it (owner, assigned agent,
 * collaborators, admin) can send. All permission checks happen here.
 */
@Injectable()
export class TicketMessageService {
  constructor(
    // Ticket table (to load the ticket for permission checks).
    @InjectRepository(Ticket) private readonly tickets: Repository<Ticket>,
    // Chat messages table.
    @InjectRepository(TicketMessage)
    private readonly messages: Repository<TicketMessage>,
    // Message attachments table.
    @InjectRepository(TicketMessageAttachment)
    private readonly attachments: Repository<TicketMessageAttachment>,
    // Per-user last-read markers.
    @InjectRepository(TicketReadState)
    private readonly readStates: Repository<TicketReadState>,
    // In-memory cache for message lists.
    private readonly cache: AppCacheService,
  ) {}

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

  /** Loads the ticket and throws 404 if missing or 403 if the user may not view it. */
  private async getTicketForAccess(user: User, ticketId: number) {
    // Ticket with the relations needed for the permission check.
    const ticket = await this.tickets.findOne({
      where: { id: ticketId },
      relations: ['createdBy', 'assignedTo', 'participants', 'participants.agent'],
    });

    if (!ticket) throw new NotFoundException('Ticket not found');

    if (!canAccessTicket(user, ticket)) {
      throw new ForbiddenException('Not your ticket');
    }

    return ticket;
  }

  /** Clears the cached message lists of one ticket. */
  private invalidateTicketMessageCaches(ticketId: number) {
    this.cache.delByPrefix(`ticket:messages:${ticketId}:`);
  }

  /**
   * Clears caches affected by a message change: the ticket's messages plus the ticket lists
   * (unread counts) of one user, or of everyone when no user id is given.
   */
  private invalidateTicketListCachesForMessage(ticketId: number, userId?: string) {
    this.invalidateTicketMessageCaches(ticketId);
    if (userId) {
      this.cache.delByPrefix(`user:tickets:userId=${userId}:`);
      this.cache.delByPrefix(`agent:tickets:userId=${userId}:`);
      return;
    }
    this.cache.delByPrefix('user:tickets:');
    this.cache.delByPrefix('agent:tickets:');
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

  /** Shapes an attachment for the API response, including its download URL. */
  private toAttachmentDto(
    attachment: TicketMessageAttachment,
    ticketId: number,
    messageId: string,
  ) {
    return {
      id: attachment.id,
      originalName: attachment.originalName,
      filename: attachment.filename,
      mimeType: attachment.mimeType,
      size: attachment.size,
      url: `/api/tickets/${ticketId}/messages/${messageId}/attachments/${attachment.id}`,
    };
  }

  /** Shapes a message for the API response (text, time, sender with roles, attachments). */
  private toDto(message: TicketMessage, ticketId: number) {
    return {
      id: message.id,
      message: message.message,
      createdAt: message.createdAt,
      updatedAt: message.updatedAt,
      sender: {
        id: message.sender.id,
        name: message.sender.name,
        email: message.sender.email,
        avatarUrl: message.sender.avatarUrl,
        roles: message.sender.roles?.map((role) => role.name) ?? [],
      },
      attachments: (message.attachments ?? []).map((attachment) =>
        this.toAttachmentDto(attachment, ticketId, message.id),
      ),
    };
  }

  /** Like getTicketForAccess, but also requires permission to ACT on the ticket (403 otherwise). */
  private async getTicketForAct(user: User, ticketId: number) {
    const ticket = await this.getTicketForAccess(user, ticketId);
    if (!canActOnTicket(user, ticket)) {
      throw new ForbiddenException('You do not have permission to act on this ticket');
    }
    return ticket;
  }

  /**
   * Paginated chat messages of a ticket (default oldest first, 50 per page, max 100), optionally
   * filtered by a text search. Cached for 3 seconds per user and request.
   */
  async listForTicket(
    user: User,
    ticketId: number,
    dto: ListTicketMessagesDto = {},
  ) {
    const ticket = await this.getTicketForAccess(user, ticketId);
    // Validated page number and page size.
    const page = this.normalizePage(dto.page, 1);
    const limit = this.normalizeLimit(dto.limit, 50, 100);
    // Sort direction by time; anything other than 'DESC' means oldest first.
    const sort = dto.sort === 'DESC' ? 'DESC' : 'ASC';
    // Optional text to look for inside messages.
    const search = dto.search?.trim();
    // Cache entry name made from the ticket, user and request.
    const cacheKey = `ticket:messages:${ticket.id}:userId=${user.id}:payload=${this.cache.stableHash({
      page,
      limit,
      sort,
      search,
    })}`;

    return this.cache.remember(cacheKey, 3, async () => {
    // Query: messages with sender, sender roles and attachments, sorted and paged.
    const qb = this.messages
      .createQueryBuilder('message')
      .leftJoinAndSelect('message.sender', 'sender')
      .leftJoinAndSelect('sender.roles', 'senderRoles')
      .leftJoinAndSelect('message.attachments', 'attachments')
      .where('message.ticket = :ticketId', { ticketId: ticket.id })
      .orderBy('message.createdAt', sort)
      .addOrderBy('attachments.createdAt', 'ASC')
      .skip((page - 1) * limit)
      .take(limit);

    if (search) {
      qb.andWhere('LOWER(message.message) LIKE :search', {
        search: `%${search.toLowerCase()}%`,
      });
    }

    // Messages of this page, and the total count over all pages.
    const [items, total] = await qb.getManyAndCount();

    return {
      items: items.map((message) => this.toDto(message, ticket.id)),
      page,
      limit,
      total,
      totalPages: total > 0 ? Math.ceil(total / limit) : 0,
    };
    });
  }

  /**
   * Sends a message (text up to 5000 characters and/or attachments; at least one is required).
   * Only users who may act on the ticket can send. Returns the saved message.
   */
  async createForTicket(
    user: User,
    ticketId: number,
    dto: CreateTicketMessageDto,
    files?: Express.Multer.File[],
  ) {
    const ticket = await this.getTicketForAct(user, ticketId);
    // Trimmed message text, or null when empty.
    const text = dto.message?.trim() || null;

    if (!text && !files?.length) {
      throw new BadRequestException('Message or attachment is required');
    }

    if (text && text.length > 5000) {
      throw new BadRequestException('Message must not exceed 5000 characters');
    }

    // The saved message row.
    const message = await this.messages.save(
      this.messages.create({
        ticket,
        sender: user,
        message: text,
      }),
    );

    if (files?.length) {
      // One attachment record per uploaded file.
      const rows = files.map((file) =>
        this.attachments.create({
          message,
          originalName: file.originalname,
          filename: file.filename,
          mimeType: file.mimetype,
          size: file.size,
          path: file.path,
        }),
      );
      await this.attachments.save(rows);
    }

    // Message reloaded with sender and attachments for the response.
    const saved = await this.messages.findOne({
      where: { id: message.id, ticket: { id: ticket.id } },
      relations: ['sender', 'sender.roles', 'attachments'],
    });

    if (!saved) throw new NotFoundException('Message not found');
    this.invalidateTicketListCachesForMessage(ticket.id);
    return this.toDto(saved, ticket.id);
  }

  /** Marks the conversation as read for the caller (stores the current time and newest message id). */
  async markTicketMessagesAsRead(user: User, ticketId: number) {
    const ticket = await this.getTicketForAccess(user, ticketId);
    // Newest message of the ticket (may be undefined if there are none).
    const latestMessage = await this.messages.findOne({
      where: { ticket: { id: ticket.id } },
      select: { id: true, createdAt: true },
      order: { createdAt: 'DESC' },
    });
    // The moment the user read the chat.
    const now = new Date();

    // The user's existing read marker for this ticket, or created below if missing.
    let readState = await this.readStates.findOne({
      where: {
        ticket: { id: ticket.id },
        user: { id: user.id },
      },
      relations: ['ticket', 'user'],
    });

    if (!readState) {
      readState = this.readStates.create({
        ticket,
        user,
      });
    }

    readState.lastReadAt = now;
    readState.lastReadMessageId = latestMessage?.id ?? null;
    await this.readStates.save(readState);
    this.invalidateTicketListCachesForMessage(ticket.id, user.id);

    return {
      success: true,
      ticketId: ticket.id,
      lastReadAt: readState.lastReadAt,
      lastReadMessageId: readState.lastReadMessageId,
    };
  }

  /** Finds one attachment that belongs to the given message of a ticket the user may view; 404 otherwise. */
  async getAttachmentFor(
    user: User,
    ticketId: number,
    messageId: string,
    attachmentId: string,
  ) {
    const ticket = await this.getTicketForAccess(user, ticketId);
    // Looked up by attachment, message AND ticket so ids cannot be mixed across tickets.
    const attachment = await this.attachments.findOne({
      where: {
        id: attachmentId,
        message: { id: messageId, ticket: { id: ticket.id } },
      },
      relations: ['message', 'message.ticket'],
    });

    if (!attachment) throw new NotFoundException('Attachment not found');
    return attachment;
  }

  /** Paginated attachment metadata (default 20 per page, max 100) of one message. */
  async listAttachmentsForMessage(
    user: User,
    ticketId: number,
    messageId: string,
    dto: ListMessageAttachmentsDto = {},
  ) {
    const ticket = await this.getTicketForAccess(user, ticketId);
    // Only the id is needed, to confirm the message belongs to this ticket.
    const message = await this.messages.findOne({
      where: { id: messageId, ticket: { id: ticket.id } },
      select: { id: true },
    });

    if (!message) throw new NotFoundException('Message not found');

    // Validated page number and page size.
    const page = this.normalizePage(dto.page, 1);
    const limit = this.normalizeLimit(dto.limit, 20, 100);
    const [items, total] = await this.attachments.findAndCount({
      where: { message: { id: message.id } },
      order: { createdAt: 'ASC' },
      take: limit,
      skip: (page - 1) * limit,
    });

    return {
      items: items.map((attachment) =>
        this.toAttachmentDto(attachment, ticket.id, message.id),
      ),
      page,
      limit,
      total,
      totalPages: total > 0 ? Math.ceil(total / limit) : 0,
    };
  }

  /** Deletes a message and its attachment files. Only the sender or an admin may delete it. */
  async removeFor(user: User, ticketId: number, messageId: string) {
    const ticket = await this.getTicketForAccess(user, ticketId);
    // The message with its sender and attachments (to delete the files).
    const message = await this.messages.findOne({
      where: { id: messageId, ticket: { id: ticket.id } },
      relations: ['sender', 'attachments'],
    });

    if (!message) throw new NotFoundException('Message not found');

    // The caller is an admin.
    const isAdmin = hasRole(user, RoleEnum.ADMIN);
    // The caller wrote the message.
    const isSender = message.sender.id === user.id;

    if (!isAdmin && !isSender) {
      throw new ForbiddenException('Only the sender or admin can delete this message');
    }

    for (const attachment of message.attachments ?? []) {
      this.deleteFileIfExists(attachment.path);
    }

    await this.messages.remove(message);
    this.invalidateTicketListCachesForMessage(ticket.id);
    return { ok: true };
  }
}
