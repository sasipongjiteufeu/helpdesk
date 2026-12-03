import {
  BadRequestException, Controller, Get, Post, Body, Param, Patch, Delete,
  Query, Req, Res, UseGuards, UseInterceptors, UploadedFiles, ValidationPipe
} from '@nestjs/common';
import express from 'express';
import { FilesInterceptor } from '@nestjs/platform-express';
import { TicketService } from './ticket.service';
import { TicketMessageService } from './ticket-message.service';
import { CreateTicketDto } from './dto/create-ticket.dto';
import { CreateTicketMessageDto } from './dto/create-ticket-message.dto';
import { ListTicketMessagesDto } from './dto/list-ticket-messages.dto';
import { ListMessageAttachmentsDto } from './dto/list-message-attachments.dto';
import { LeaveTicketDto } from './dto/leave-ticket.dto';
import { ListTicketParticipantsDto } from './dto/list-ticket-participants.dto';
import { AddTicketAgentsDto } from './dto/add-ticket-agents.dto';
import { CreateTicketTagDto } from './dto/create-ticket-tag.dto';
import { ListTicketTagsDto } from './dto/list-ticket-tags.dto';
import { UpsertTicketRatingDto } from './dto/upsert-ticket-rating.dto';
import { AuthenticatedGuard } from 'src/auth/guards/authenticated.guard';
import { RolesGuard } from 'src/auth/guards/roles.guard';
import { Roles } from 'src/auth/decorators/roles.decorator';
import { RoleEnum } from 'src/role/entities/role.enum';
import * as path from 'path';
import * as fs from 'fs';
import { FilterTicketDto } from './dto/filter-ticket.dto';
import { UpdateTicketDto } from './dto/update-ticket.dto';
import { AssignTicketDto, ChangeTicketStatusDto } from './dto/ticket-mutations.dto';
import { ListTicketTagsDto as PaginationDto } from './dto/list-ticket-tags.dto';
import { UploadSafetyInterceptor, safeFileHeaders } from './upload-safety';

/**
 * HTTP routes under /api/tickets. This class only checks roles and passes the
 * request on; the real rules (ownership, status changes, ...) live in TicketService
 * and TicketMessageService. `req.user` is the logged-in user set by Passport.
 */
@Controller('tickets')

export class TicketController {
  constructor(
    // Ticket business logic (create, list, update, tags, collaborators, ratings).
    private readonly svc: TicketService,
    // Chat message logic (messages, attachments, read state).
    private readonly messages: TicketMessageService,
  ) { }


  /** POST /tickets: create a ticket from a multipart form (title, detail, tel?, up to 10 pictures). */
  @Post()
  @UseGuards(AuthenticatedGuard, RolesGuard)
  @Roles(RoleEnum.USER, RoleEnum.AGENT, RoleEnum.ADMIN)
  @UseInterceptors(FilesInterceptor('pictures', 10), UploadSafetyInterceptor)
  create(
    @Body() dto: CreateTicketDto,
    @UploadedFiles() files: Express.Multer.File[],
    @Req() req: any,
  ) {
    return this.svc.create(dto, req.user, files);
  }

  /** GET /tickets: paginated list (a USER sees only their own tickets, staff see all). */
  @Get()
  @UseGuards(AuthenticatedGuard, RolesGuard)
  @Roles(RoleEnum.USER, RoleEnum.AGENT, RoleEnum.ADMIN)
  findAll(@Req() req: any, @Query() query: PaginationDto) {
    return this.svc.findAllFor(req.user, { page: query.page ?? 1, limit: query.limit ?? 20 });
  }
  
/** POST /tickets/public: public queue list (no login) with the same safe fields as the GET version; body carries paging. */
@Post('public')
findAllPublicPost(
  @Body() body: PaginationDto,
) {
  const page = body.page ?? 1;
  const limit = body.limit ?? 20;
  return this.svc.findAllPublicPost({ page, limit }); // 👈 use the new method
}
  /** GET /tickets/public: public queue list (no login) for the landing page; only safe fields are returned. */
  @Get('public')
  findAllPublic(@Query() query: PaginationDto) {
    return this.svc.findAllPublic({ page: query.page ?? 1, limit: query.limit ?? 20 });
  }

  /** POST /tickets/filter: server-side search/filter (status, text, dates...) limited to what the caller may see. */
  @Post('filter')
  @UseGuards(AuthenticatedGuard, RolesGuard)
  @Roles(RoleEnum.USER, RoleEnum.AGENT, RoleEnum.ADMIN)
  filter(@Req() req: any, @Body() dto: FilterTicketDto) {
    return this.svc.filterFor(req.user, dto);
  }


  /** POST /tickets/mine: paginated list of tickets the caller created. */
  @Post('mine')
  @UseGuards(AuthenticatedGuard, RolesGuard)
  @Roles(RoleEnum.USER, RoleEnum.AGENT, RoleEnum.ADMIN)
  findAllMine(@Req() req: any, @Body() body: PaginationDto) {
    const page = body.page ?? 1;
    const limit = body.limit ?? 20;
    return this.svc.findAllMine(req.user, { page, limit });
  }

  /** POST /tickets/:ticketId/join: legacy self-join; the service rejects it (collaborators must be added by the assigned agent). */
  @Post(':ticketId/join')
  @UseGuards(AuthenticatedGuard, RolesGuard)
  @Roles(RoleEnum.AGENT, RoleEnum.ADMIN)
  joinTicket(@Param('ticketId') ticketId: number, @Req() req: any) {
    return this.svc.joinTicket(ticketId, req.user);
  }

  /** POST /tickets/:ticketId/agents: add one or more collaborating agents (assigned agent only). */
  @Post(':ticketId/agents')
  @UseGuards(AuthenticatedGuard, RolesGuard)
  @Roles(RoleEnum.AGENT, RoleEnum.ADMIN)
  addTicketAgents(
    @Param('ticketId') ticketId: number,
    @Body(new ValidationPipe({ whitelist: true, transform: true })) dto: AddTicketAgentsDto,
    @Req() req: any,
  ) {
    return this.svc.addAgentsToTicket(ticketId, req.user, dto);
  }

  /** DELETE /tickets/:ticketId/agents/:agentId: remove a collaborator. */
  @Delete(':ticketId/agents/:agentId')
  @UseGuards(AuthenticatedGuard, RolesGuard)
  @Roles(RoleEnum.AGENT, RoleEnum.ADMIN)
  removeTicketAgent(
    @Param('ticketId') ticketId: number,
    @Param('agentId') agentId: string,
    @Req() req: any,
  ) {
    return this.svc.removeAgentFromTicket(ticketId, req.user, agentId);
  }

  /** POST /tickets/:ticketId/leave: a collaborator leaves the ticket (body may name the agent). */
  @Post(':ticketId/leave')
  @UseGuards(AuthenticatedGuard, RolesGuard)
  @Roles(RoleEnum.AGENT, RoleEnum.ADMIN)
  leaveTicket(
    @Param('ticketId') ticketId: number,
    @Body() dto: LeaveTicketDto,
    @Req() req: any,
  ) {
    return this.svc.leaveTicket(ticketId, req.user, dto);
  }

  /** POST /tickets/:ticketId/participants/list: paginated list of the primary agent and collaborators. */
  @Post(':ticketId/participants/list')
  @UseGuards(AuthenticatedGuard, RolesGuard)
  @Roles(RoleEnum.USER, RoleEnum.AGENT, RoleEnum.ADMIN)
  listParticipants(
    @Param('ticketId') ticketId: number,
    @Body() dto: ListTicketParticipantsDto,
    @Req() req: any,
  ) {
    return this.svc.listParticipantsForTicket(req.user, ticketId, dto);
  }

  /** POST /tickets/:ticketId/tags/list: paginated list of the ticket's tags (staff only). */
  @Post(':ticketId/tags/list')
  @UseGuards(AuthenticatedGuard, RolesGuard)
  @Roles(RoleEnum.AGENT, RoleEnum.ADMIN)
  listTags(
    @Param('ticketId') ticketId: number,
    @Body() dto: ListTicketTagsDto,
    @Req() req: any,
  ) {
    return this.svc.listTagsForTicket(req.user, ticketId, dto);
  }

  /** POST /tickets/:ticketId/tags: add a tag to the ticket (staff only). */
  @Post(':ticketId/tags')
  @UseGuards(AuthenticatedGuard, RolesGuard)
  @Roles(RoleEnum.AGENT, RoleEnum.ADMIN)
  createTag(
    @Param('ticketId') ticketId: number,
    @Body() dto: CreateTicketTagDto,
    @Req() req: any,
  ) {
    return this.svc.createTagForTicket(req.user, ticketId, dto);
  }

  /** DELETE /tickets/:ticketId/tags/:tagId: delete a tag. */
  @Delete(':ticketId/tags/:tagId')
  @UseGuards(AuthenticatedGuard, RolesGuard)
  @Roles(RoleEnum.AGENT, RoleEnum.ADMIN)
  deleteTag(
    @Param('ticketId') ticketId: number,
    @Param('tagId') tagId: string,
    @Req() req: any,
  ) {
    return this.svc.deleteTagForTicket(req.user, ticketId, tagId);
  }

  /** GET /tickets/:id/rating: the caller's rating of this ticket, or null. */
  @Get(':id/rating')
  @UseGuards(AuthenticatedGuard, RolesGuard)
  @Roles(RoleEnum.USER, RoleEnum.AGENT, RoleEnum.ADMIN)
  getRating(@Param('id') id: number, @Req() req: any) {
    return this.svc.getRatingFor(req.user, id);
  }

  /** POST /tickets/:id/rating: create or update the caller's rating (1-5 stars + optional comment). */
  @Post(':id/rating')
  @UseGuards(AuthenticatedGuard, RolesGuard)
  @Roles(RoleEnum.USER, RoleEnum.AGENT, RoleEnum.ADMIN)
  upsertRating(
    @Param('id') id: number,
    @Body(new ValidationPipe({ whitelist: true })) dto: UpsertTicketRatingDto,
    @Req() req: any,
  ) {
    return this.svc.upsertRatingFor(req.user, id, dto);
  }


  /** GET /tickets/:id: full ticket details if the caller may access it. */
  @Get(':id')
  @UseGuards(AuthenticatedGuard, RolesGuard)
  @Roles(RoleEnum.USER, RoleEnum.AGENT, RoleEnum.ADMIN)
  findOne(@Param('id') id: number, @Req() req: any) {
    return this.svc.findOneFor(req.user, id);
  }

  /** GET /tickets/:id/picture: bytes of the first image (204 No Content if there is none). */
  @Get(':id/picture')
  @UseGuards(AuthenticatedGuard, RolesGuard)
  @Roles(RoleEnum.USER, RoleEnum.AGENT, RoleEnum.ADMIN)
  async getPicture(@Param('id') id: number, @Req() req: any, @Res() res: express.Response) {
    const t = await this.svc.findOneFor(req.user, id); // now includes images
    // First attached image, if any.
    const firstImage = t.images?.[0];
    if (!firstImage || !firstImage.path) return res.status(204).send();

    // Absolute file path on disk (stored paths may be relative to the working directory).
    const absPath = path.isAbsolute(firstImage.path)
      ? firstImage.path
      : path.join(process.cwd(), firstImage.path);
    if (!fs.existsSync(absPath)) return res.status(204).send();

    safeFileHeaders(res, firstImage.mimeType, firstImage.filename || 'attachment');
    return res.sendFile(absPath);
  }
  /** GET /tickets/:id/images/:imageId: bytes of one specific image (access is checked first). */
  @Get(':id/images/:imageId')
  @UseGuards(AuthenticatedGuard, RolesGuard)
  @Roles(RoleEnum.USER, RoleEnum.AGENT, RoleEnum.ADMIN)
  async getImage(
    @Param('id') id: number,
    @Param('imageId') imageId: string,
    @Req() req: any,
    @Res() res: express.Response,
  ) {
    // Image record (the service verifies the caller may see this ticket).
    const img = await this.svc.getImageFor(req.user, id, imageId);
    // Absolute file path on disk, or null when no path is stored.
    const absPath = img.path && path.isAbsolute(img.path)
      ? img.path
      : img.path
        ? path.join(process.cwd(), img.path)
        : null;

    if (!absPath || !fs.existsSync(absPath)) {
      return res.status(204).send();
    }

    safeFileHeaders(res, img.mimeType, img.filename || 'attachment');
    return res.sendFile(absPath);
  }
  /** GET /tickets/:id/images: metadata (not bytes) of all images on the ticket. */
  @Get(':id/images')
  @UseGuards(AuthenticatedGuard, RolesGuard)
  @Roles(RoleEnum.USER, RoleEnum.AGENT, RoleEnum.ADMIN)
  getAllImages(@Param('id') id: number, @Req() req: any) {
    return this.svc.getAllImagesFor(req.user, id);
  }

  /** POST /tickets/:ticketId/messages/list: paginated/searchable chat messages of the ticket. */
  @Post(':ticketId/messages/list')
  @UseGuards(AuthenticatedGuard, RolesGuard)
  @Roles(RoleEnum.USER, RoleEnum.AGENT, RoleEnum.ADMIN)
  listMessages(
    @Param('ticketId') ticketId: number,
    @Body() dto: ListTicketMessagesDto,
    @Req() req: any,
  ) {
    return this.messages.listForTicket(req.user, ticketId, dto);
  }

  /**
   * POST /tickets/:ticketId/messages: send a chat message with up to 10 attachments.
   * The fileFilter allows only PNG/JPEG/WebP/PDF/text/ZIP; UploadSafetyInterceptor then checks real file contents.
   */
  @Post(':ticketId/messages')
  @UseGuards(AuthenticatedGuard, RolesGuard)
  @Roles(RoleEnum.USER, RoleEnum.AGENT, RoleEnum.ADMIN)
  @UseInterceptors(FilesInterceptor('attachments', 10, {
    fileFilter: (req, file, cb) => {
      // Allowed attachment MIME types.
      const allowed = new Set([
        'image/png',
        'image/jpeg',
        'image/webp',
        'application/pdf',
        'text/plain',
        'application/zip',
      ]);

      if (!allowed.has(file.mimetype)) {
        return cb(new BadRequestException('Unsupported attachment type'), false);
      }

      cb(null, true);
    },
  }), UploadSafetyInterceptor)
  createMessage(
    @Param('ticketId') ticketId: number,
    @Body() dto: CreateTicketMessageDto,
    @UploadedFiles() files: Express.Multer.File[],
    @Req() req: any,
  ) {
    return this.messages.createForTicket(req.user, ticketId, dto, files);
  }

  /** POST /tickets/:ticketId/messages/read: mark the conversation as read for the caller. */
  @Post(':ticketId/messages/read')
  @UseGuards(AuthenticatedGuard, RolesGuard)
  @Roles(RoleEnum.USER, RoleEnum.AGENT, RoleEnum.ADMIN)
  markMessagesRead(@Param('ticketId') ticketId: number, @Req() req: any) {
    return this.messages.markTicketMessagesAsRead(req.user, ticketId);
  }

  /** GET /tickets/:ticketId/messages/:messageId/attachments/:attachmentId: download one attachment (404 if the file is missing). */
  @Get(':ticketId/messages/:messageId/attachments/:attachmentId')
  @UseGuards(AuthenticatedGuard, RolesGuard)
  @Roles(RoleEnum.USER, RoleEnum.AGENT, RoleEnum.ADMIN)
  async getMessageAttachment(
    @Param('ticketId') ticketId: number,
    @Param('messageId') messageId: string,
    @Param('attachmentId') attachmentId: string,
    @Req() req: any,
    @Res() res: express.Response,
  ) {
    // Attachment record (the service verifies access to the ticket).
    const attachment = await this.messages.getAttachmentFor(
      req.user,
      ticketId,
      messageId,
      attachmentId,
    );
    // Absolute file path on disk.
    const absPath = path.isAbsolute(attachment.path)
      ? attachment.path
      : path.join(process.cwd(), attachment.path);

    if (!fs.existsSync(absPath)) {
      return res.status(404).send();
    }

    safeFileHeaders(res, attachment.mimeType, attachment.originalName);
    return res.sendFile(absPath);
  }

  /** POST /tickets/:ticketId/messages/:messageId/attachments/list: paginated attachment metadata of one message. */
  @Post(':ticketId/messages/:messageId/attachments/list')
  @UseGuards(AuthenticatedGuard, RolesGuard)
  @Roles(RoleEnum.USER, RoleEnum.AGENT, RoleEnum.ADMIN)
  listMessageAttachments(
    @Param('ticketId') ticketId: number,
    @Param('messageId') messageId: string,
    @Body() dto: ListMessageAttachmentsDto,
    @Req() req: any,
  ) {
    return this.messages.listAttachmentsForMessage(
      req.user,
      ticketId,
      messageId,
      dto,
    );
  }

  /** DELETE /tickets/:ticketId/messages/:messageId: delete a chat message (the service checks who may). */
  @Delete(':ticketId/messages/:messageId')
  @UseGuards(AuthenticatedGuard, RolesGuard)
  @Roles(RoleEnum.USER, RoleEnum.AGENT, RoleEnum.ADMIN)
  removeMessage(
    @Param('ticketId') ticketId: number,
    @Param('messageId') messageId: string,
    @Req() req: any,
  ) {
    return this.messages.removeFor(req.user, ticketId, messageId);
  }


  /** PATCH /tickets/:id: edit title/detail/tel and add pictures (permission checked in the service). */
  @Patch(':id')
  @UseGuards(AuthenticatedGuard, RolesGuard)
  @Roles(RoleEnum.USER, RoleEnum.AGENT, RoleEnum.ADMIN)
  @UseInterceptors(FilesInterceptor('pictures', 10), UploadSafetyInterceptor)
  update(
    @Param('id') id: number,
    @Body() dto: UpdateTicketDto,
    @UploadedFiles() files: Express.Multer.File[],
    @Req() req: any,
  ) {
    return this.svc.updateFor(req.user, id, dto, files);
  }

  /** PATCH /tickets/:id/assign: assign the ticket to an agent (staff only). */
  @Patch(':id/assign')
  @UseGuards(AuthenticatedGuard, RolesGuard)
  @Roles(RoleEnum.AGENT, RoleEnum.ADMIN)
  assign(@Param('id') id: number, @Body() dto: AssignTicketDto, @Req() req: any) {
    return this.svc.assign(id, dto, req.user);
  }

  /** PATCH /tickets/:id/status: change OPEN / IN_PROGRESS / RESOLVED (staff only). */
  @UseGuards(AuthenticatedGuard, RolesGuard)
  @Patch(':id/status')
  @Roles(RoleEnum.AGENT, RoleEnum.ADMIN)
  changeStatus(@Param('id') id: number, @Body() dto: ChangeTicketStatusDto, @Req() req,) {
    return this.svc.changeStatusFor(id, req.user, dto);
  }

  /** DELETE /tickets/:id: delete a ticket (admin, or the owner while it is still OPEN and unassigned). */
  @Delete(':id')
  @UseGuards(AuthenticatedGuard, RolesGuard)
  @Roles(RoleEnum.USER, RoleEnum.ADMIN)
  remove(@Param('id') id: number, @Req() req: any) {
    return this.svc.removeFor(req.user, id);
  }


}
