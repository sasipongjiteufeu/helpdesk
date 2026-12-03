import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import express from 'express';
import { AuthenticatedGuard } from 'src/auth/guards/authenticated.guard';
import { RolesGuard } from 'src/auth/guards/roles.guard';
import { Roles } from 'src/auth/decorators/roles.decorator';
import { RoleEnum } from 'src/role/entities/role.enum';
import { safeFileHeaders } from 'src/ticket/upload-safety';
import { RepairFormService } from './repair_form.service';
import { SaveRepairAgentDto } from './dto/save-repair-agent.dto';
import { SaveRepairUserDto } from './dto/save-repair-user.dto';
import { CreateEditRequestDto } from './dto/create-edit-request.dto';
import { DecideEditRequestDto } from './dto/decide-edit-request.dto';

/**
 * Routes under /api/tickets/:ticketId/repair-form. This class checks login and roles only; ownership,
 * signing and edit-request rules live in RepairFormService.
 */
@Controller('tickets/:ticketId/repair-form')
export class RepairFormController {
  constructor(private readonly repairForms: RepairFormService) {}

  /** GET: latest frozen version, integrity, pending request and permissions. */
  @Get()
  @UseGuards(AuthenticatedGuard, RolesGuard)
  @Roles(RoleEnum.USER, RoleEnum.AGENT, RoleEnum.ADMIN)
  get(@Param('ticketId', ParseIntPipe) ticketId: number, @Req() req: any) {
    return this.repairForms.getForTicket(req.user, ticketId);
  }

  /** GET history: every version with its fingerprint and every edit request. */
  @Get('history')
  @UseGuards(AuthenticatedGuard, RolesGuard)
  @Roles(RoleEnum.USER, RoleEnum.AGENT, RoleEnum.ADMIN)
  history(@Param('ticketId', ParseIntPipe) ticketId: number, @Req() req: any) {
    return this.repairForms.getHistory(req.user, ticketId);
  }

  /** GET versions/:no/signature: the signature image frozen in that version. */
  @Get('versions/:versionNo/signature')
  @UseGuards(AuthenticatedGuard, RolesGuard)
  @Roles(RoleEnum.USER, RoleEnum.AGENT, RoleEnum.ADMIN)
  async versionSignature(
    @Param('ticketId', ParseIntPipe) ticketId: number,
    @Param('versionNo', ParseIntPipe) versionNo: number,
    @Req() req: any,
    @Res() res: express.Response,
  ) {
    const file = await this.repairForms.getVersionSignature(req.user, ticketId, versionNo);
    safeFileHeaders(res, file.mimeType, `signature-v${versionNo}`);
    return res.sendFile(file.absPath);
  }

  /** POST: แจ้งซ่อม — create the form and sign Section 3. */
  @Post()
  @UseGuards(AuthenticatedGuard, RolesGuard)
  @Roles(RoleEnum.AGENT, RoleEnum.ADMIN)
  create(@Param('ticketId', ParseIntPipe) ticketId: number, @Body() dto: SaveRepairAgentDto, @Req() req: any) {
    return this.repairForms.createForTicket(req.user, ticketId, dto);
  }

  /** POST agent: แก้ไขและลงนามใหม่ — re-sign Section 3 as a new version. */
  @Post('agent')
  @UseGuards(AuthenticatedGuard, RolesGuard)
  @Roles(RoleEnum.AGENT, RoleEnum.ADMIN)
  resign(@Param('ticketId', ParseIntPipe) ticketId: number, @Body() dto: SaveRepairAgentDto, @Req() req: any) {
    return this.repairForms.resign(req.user, ticketId, dto);
  }

  /** POST user: the requester's first submission of Sections 1-2. */
  @Post('user')
  @UseGuards(AuthenticatedGuard, RolesGuard)
  @Roles(RoleEnum.USER, RoleEnum.AGENT, RoleEnum.ADMIN)
  submitUser(@Param('ticketId', ParseIntPipe) ticketId: number, @Body() dto: SaveRepairUserDto, @Req() req: any) {
    return this.repairForms.submitUserPart(req.user, ticketId, dto);
  }

  /** POST edit-requests: ส่งเรื่องขอแก้ไข. */
  @Post('edit-requests')
  @UseGuards(AuthenticatedGuard, RolesGuard)
  @Roles(RoleEnum.USER, RoleEnum.AGENT, RoleEnum.ADMIN)
  requestEdit(@Param('ticketId', ParseIntPipe) ticketId: number, @Body() dto: CreateEditRequestDto, @Req() req: any) {
    return this.repairForms.createEditRequest(req.user, ticketId, dto);
  }

  /** POST edit-requests/:requestId/cancel: the requester withdraws a pending request. */
  @Post('edit-requests/:requestId/cancel')
  @UseGuards(AuthenticatedGuard, RolesGuard)
  @Roles(RoleEnum.USER, RoleEnum.AGENT, RoleEnum.ADMIN)
  cancel(
    @Param('ticketId', ParseIntPipe) ticketId: number,
    @Param('requestId', ParseUUIDPipe) requestId: string,
    @Req() req: any,
  ) {
    return this.repairForms.cancelEditRequest(req.user, ticketId, requestId);
  }

  /** POST edit-requests/:requestId/approve: ยืนยันการแก้ไข. */
  @Post('edit-requests/:requestId/approve')
  @UseGuards(AuthenticatedGuard, RolesGuard)
  @Roles(RoleEnum.AGENT, RoleEnum.ADMIN)
  approve(
    @Param('ticketId', ParseIntPipe) ticketId: number,
    @Param('requestId', ParseUUIDPipe) requestId: string,
    @Body() dto: DecideEditRequestDto,
    @Req() req: any,
  ) {
    return this.repairForms.approveEditRequest(req.user, ticketId, requestId, dto);
  }

  /** POST edit-requests/:requestId/reject: ไม่ยืนยัน. */
  @Post('edit-requests/:requestId/reject')
  @UseGuards(AuthenticatedGuard, RolesGuard)
  @Roles(RoleEnum.AGENT, RoleEnum.ADMIN)
  reject(
    @Param('ticketId', ParseIntPipe) ticketId: number,
    @Param('requestId', ParseUUIDPipe) requestId: string,
    @Body() dto: DecideEditRequestDto,
    @Req() req: any,
  ) {
    return this.repairForms.rejectEditRequest(req.user, ticketId, requestId, dto);
  }
}
