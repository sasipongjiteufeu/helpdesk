import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { Ticket, TicketStatus } from 'src/ticket/entities/ticket.entity';
import { User } from 'src/user/entities/user.entity';
import { TicketMessageService } from 'src/ticket/ticket-message.service';
import {
  canDecideRepairEdit,
  canFillRepairForm,
  canManageRepairForm,
  canViewRepairForm,
} from 'src/ticket/ticket-permissions';
import { RepairForm } from './entities/repair_form.entity';
import { RepairFormAgent } from './entities/repair_form_agent.entity';
import { RepairFormVersion } from './entities/repair-form-version.entity';
import { RepairFormEditRequest } from './entities/repair-form-edit-request.entity';
import {
  RepairEditRequestStatus,
  RepairFormVersionEvent,
  RepairProblemType,
} from './entities/repair-problem-type.enum';
import { SaveRepairAgentDto } from './dto/save-repair-agent.dto';
import { SaveRepairUserDto } from './dto/save-repair-user.dto';
import { CreateEditRequestDto } from './dto/create-edit-request.dto';
import { DecideEditRequestDto } from './dto/decide-edit-request.dto';
import { canonicalJson, computeVersionHash } from './repair-form-integrity';
import {
  REPAIR_TICKET_RELATIONS,
  RepairApproval,
  RepairFormView,
  RepairSnapshot,
  RepairSnapshotDraft,
  RepairUserFields,
  buildSnapshot,
  displayName,
  parseSnapshot,
  toRepairFormView,
} from './repair-form.view';
import { SignatureService } from './signature.service';

/** User-facing (Thai) error messages. */
export const REPAIR_MSG = {
  noForm: 'ยังไม่มีใบแจ้งซ่อมสำหรับ Ticket นี้',
  view: 'คุณไม่มีสิทธิ์ดูใบแจ้งซ่อมนี้',
  manage: 'เฉพาะเจ้าหน้าที่ผู้รับผิดชอบ Ticket นี้เท่านั้นที่แจ้งซ่อมได้',
  fill: 'เฉพาะผู้แจ้ง Ticket นี้เท่านั้นที่กรอกข้อมูลได้',
  unassigned: 'กรุณารับงาน Ticket นี้ก่อนแจ้งซ่อม',
  resolvedCreate: 'Ticket นี้ปิดงานแล้ว ไม่สามารถสร้างใบแจ้งซ่อมใหม่ได้',
  exists: 'Ticket นี้มีใบแจ้งซ่อมแล้ว',
  noSignature: 'กรุณาตั้งค่าลายเซ็นก่อนลงนาม',
  submitted: 'ส่งข้อมูลแล้ว หากต้องการแก้ไขกรุณาส่งเรื่องขอแก้ไข',
  notSubmitted: 'ยังไม่ได้ส่งข้อมูลผู้แจ้ง กรุณากรอกใบแจ้งซ่อมก่อน',
  pending: 'มีคำขอแก้ไขที่รอการยืนยันอยู่แล้ว',
  notPending: 'คำขอนี้ไม่อยู่ในสถานะรอยืนยัน',
  noRequest: 'ไม่พบคำขอแก้ไขนี้',
  decide: 'คุณไม่มีสิทธิ์ยืนยันคำขอแก้ไขนี้',
  cancel: 'เฉพาะผู้ส่งคำขอเท่านั้นที่ยกเลิกได้',
  phone: 'กรุณากรอกเบอร์โทรศัพท์หรือเบอร์ภายในอย่างน้อย 1 หมายเลข',
  software: 'กรุณาระบุโปรแกรมที่มีปัญหา',
  other: 'กรุณาระบุปัญหาอื่นๆ',
  noVersion: 'ไม่พบฉบับที่ระบุ',
  noSignatureFile: 'ไม่พบลายเซ็นของฉบับนี้ หรือไฟล์ไม่ตรงกับที่ลงนามไว้',
};

/**
 * Repair forms (ใบแจ้งซ่อม) with e-signature. Nothing is edited in place after signing: re-signing,
 * the requester's first submission and approved edit requests each append a frozen, hash-chained
 * RepairFormVersion. Every write runs in a transaction that first locks the Ticket row, so version
 * numbers and the chain stay consistent under double clicks. All permission checks happen here.
 */
@Injectable()
export class RepairFormService {
  private readonly logger = new Logger(RepairFormService.name);

  constructor(
    @InjectRepository(Ticket) private readonly tickets: Repository<Ticket>,
    @InjectRepository(RepairFormVersion) private readonly versions: Repository<RepairFormVersion>,
    @InjectRepository(RepairFormEditRequest) private readonly editRequests: Repository<RepairFormEditRequest>,
    private readonly signatures: SignatureService,
    private readonly dataSource: DataSource,
    private readonly ticketMessages: TicketMessageService,
  ) {}

  // ---------------------------------------------------------------- reading

  /** The form view (latest frozen version, integrity, pending request, permissions). */
  async getForTicket(user: User, ticketId: number): Promise<RepairFormView> {
    const ticket = await this.tickets.findOne({ where: { id: ticketId }, relations: REPAIR_TICKET_RELATIONS });
    if (!ticket) throw new NotFoundException('Ticket not found');
    if (!canViewRepairForm(user, ticket)) throw new ForbiddenException(REPAIR_MSG.view);
    return this.buildView(user, ticket);
  }

  /** Every version (with fingerprints) and every edit request of the form. */
  async getHistory(user: User, ticketId: number) {
    const view = await this.getForTicket(user, ticketId);
    const form = await this.requireFormOf(ticketId);
    const [versions, requests] = await Promise.all([
      this.versions.find({ where: { form: { report_id: form.report_id } }, relations: ['actor'], order: { versionNo: 'ASC' } }),
      this.editRequests.find({
        where: { form: { report_id: form.report_id } },
        relations: ['requestedBy', 'decidedBy'],
        order: { createdAt: 'DESC' },
      }),
    ]);
    return {
      integrity: view.repairForm?.integrity ?? 'BROKEN',
      versions: versions.map((v) => ({
        versionNo: v.versionNo,
        event: v.event,
        actorName: displayName(v.actor),
        createdAt: v.createdAt,
        contentHash: v.contentHash,
        prevHash: v.prevHash,
      })),
      requests: requests.map((r) => ({
        id: r.id,
        status: r.status,
        reason: r.reason,
        requestedByName: displayName(r.requestedBy),
        createdAt: r.createdAt,
        decidedByName: displayName(r.decidedBy),
        decisionNote: r.decisionNote,
        decidedAt: r.decidedAt,
        resultVersionNo: r.resultVersionNo,
      })),
    };
  }

  /** Absolute path + MIME of the signature image frozen in one version (viewers only). */
  async getVersionSignature(user: User, ticketId: number, versionNo: number) {
    await this.getForTicket(user, ticketId);
    const form = await this.requireFormOf(ticketId);
    const version = await this.versions.findOne({ where: { form: { report_id: form.report_id }, versionNo } });
    if (!version) throw new NotFoundException(REPAIR_MSG.noVersion);
    const agent = parseSnapshot(version.snapshot)?.agent;
    const absPath = this.signatures.resolveVerifiedFile(agent?.signatureSha256, agent?.signatureMime);
    if (!absPath || !agent?.signatureMime) throw new NotFoundException(REPAIR_MSG.noSignatureFile);
    return { absPath, mimeType: agent.signatureMime };
  }

  // ---------------------------------------------------------------- agent part

  /** แจ้งซ่อม: creates the form and signs Section 3 (version 1), then posts the link in the chat. */
  async createForTicket(user: User, ticketId: number, dto: SaveRepairAgentDto): Promise<RepairFormView> {
    await this.dataSource.transaction(async (m) => {
      const ticket = await this.lockTicket(m, ticketId);
      if (!ticket.assignedTo) throw new BadRequestException(REPAIR_MSG.unassigned);
      if (!canManageRepairForm(user, ticket)) throw new ForbiddenException(REPAIR_MSG.manage);
      if (ticket.status === TicketStatus.RESOLVED) throw new BadRequestException(REPAIR_MSG.resolvedCreate);
      if (ticket.repair_form) throw new ConflictException(REPAIR_MSG.exists);
      const signature = await this.requireSignature(user);

      const agent = await m.save(
        RepairFormAgent,
        m.create(RepairFormAgent, { ...this.agentFields(dto), ...this.signatureFields(user, signature) }),
      );
      const form = await m.save(
        RepairForm,
        m.create(RepairForm, { repairformAgent: agent, problemTypes: [], currentVersion: 0 }),
      );
      await m.update(Ticket, ticketId, { repair_form: form });
      await this.appendVersion(m, form, RepairFormVersionEvent.AGENT_SIGNED, user, buildSnapshot(ticket, form, agent, null));
    });

    await this.postChat(
      user,
      ticketId,
      `แจ้งซ่อมเรียบร้อยแล้ว กรุณากรอกข้อมูลผู้แจ้งซ่อมที่ลิงก์นี้\n${this.frontendBase()}/user/ticket/${ticketId}/repair-form`,
    );
    return this.getForTicket(user, ticketId);
  }

  /** แก้ไขและลงนามใหม่: replaces Section 3 with the caller's values and signature as a new version. */
  async resign(user: User, ticketId: number, dto: SaveRepairAgentDto): Promise<RepairFormView> {
    await this.dataSource.transaction(async (m) => {
      const ticket = await this.lockTicket(m, ticketId);
      if (!canManageRepairForm(user, ticket)) throw new ForbiddenException(REPAIR_MSG.manage);
      const form = this.requireForm(ticket);
      const signature = await this.requireSignature(user);

      const changes = { ...this.agentFields(dto), ...this.signatureFields(user, signature) };
      await m.update(RepairFormAgent, form.repairformAgent.id, changes);
      const agent = Object.assign(form.repairformAgent, changes);
      await this.appendVersion(m, form, RepairFormVersionEvent.AGENT_SIGNED, user, buildSnapshot(ticket, form, agent, undefined));
    });
    return this.getForTicket(user, ticketId);
  }

  // ---------------------------------------------------------------- requester part

  /** First submission of Sections 1-2 (owner only). Later changes go through edit requests. */
  async submitUserPart(user: User, ticketId: number, dto: SaveRepairUserDto): Promise<RepairFormView> {
    await this.dataSource.transaction(async (m) => {
      const ticket = await this.lockTicket(m, ticketId);
      if (!canFillRepairForm(user, ticket)) throw new ForbiddenException(REPAIR_MSG.fill);
      const form = this.requireForm(ticket);
      if (form.submittedAt) throw new ConflictException(REPAIR_MSG.submitted);
      const fields = this.checkedUserFields(dto);

      const changes = { ...this.toFormColumns(fields), submittedAt: new Date() };
      await m.update(RepairForm, form.report_id, changes);
      Object.assign(form, changes);
      await this.appendVersion(
        m, form, RepairFormVersionEvent.USER_SUBMITTED, user,
        buildSnapshot(ticket, form, form.repairformAgent, undefined),
      );
    });
    return this.getForTicket(user, ticketId);
  }

  /** ส่งเรื่องขอแก้ไข: stores the requester's new values as a pending request and notifies the agent. */
  async createEditRequest(user: User, ticketId: number, dto: CreateEditRequestDto): Promise<RepairFormView> {
    await this.dataSource.transaction(async (m) => {
      const ticket = await this.lockTicket(m, ticketId);
      if (!canFillRepairForm(user, ticket)) throw new ForbiddenException(REPAIR_MSG.fill);
      const form = this.requireForm(ticket);
      if (!form.submittedAt) throw new ConflictException(REPAIR_MSG.notSubmitted);
      const pending = await m.findOne(RepairFormEditRequest, {
        where: { form: { report_id: form.report_id }, status: RepairEditRequestStatus.PENDING },
      });
      if (pending) throw new ConflictException(REPAIR_MSG.pending);
      const fields = this.checkedUserFields(dto);

      await m.save(
        RepairFormEditRequest,
        m.create(RepairFormEditRequest, {
          form,
          requestedBy: user,
          reason: dto.reason,
          proposed: canonicalJson(fields),
          status: RepairEditRequestStatus.PENDING,
        }),
      );
    });

    await this.postChat(
      user,
      ticketId,
      `ผู้แจ้งส่งเรื่องขอแก้ไขข้อมูลในใบแจ้งซ่อม กรุณาตรวจสอบและยืนยัน\nเหตุผล: ${dto.reason}\n${this.frontendBase()}/agent/ticket/${ticketId}`,
    );
    return this.getForTicket(user, ticketId);
  }

  /** ยกเลิกคำขอ: the requester withdraws their own pending request. */
  async cancelEditRequest(user: User, ticketId: number, requestId: string): Promise<RepairFormView> {
    await this.dataSource.transaction(async (m) => {
      const ticket = await this.lockTicket(m, ticketId);
      if (!canViewRepairForm(user, ticket)) throw new ForbiddenException(REPAIR_MSG.view);
      const request = await this.requireRequest(m, this.requireForm(ticket), requestId);
      if (request.requestedBy?.id !== user.id) throw new ForbiddenException(REPAIR_MSG.cancel);
      if (request.status !== RepairEditRequestStatus.PENDING) throw new ConflictException(REPAIR_MSG.notPending);
      await m.update(RepairFormEditRequest, request.id, {
        status: RepairEditRequestStatus.CANCELLED,
        decidedBy: user,
        decidedAt: new Date(),
      });
    });
    return this.getForTicket(user, ticketId);
  }

  /** ยืนยันการแก้ไข: applies the requested values as a new EDIT_APPROVED version. */
  async approveEditRequest(user: User, ticketId: number, requestId: string, dto: DecideEditRequestDto) {
    let versionNo = 0;
    await this.dataSource.transaction(async (m) => {
      const { ticket, form, request } = await this.loadDecision(m, user, ticketId, requestId);
      const fields = parseSnapshot(request.proposed) as unknown as RepairUserFields;
      const changes = this.toFormColumns(fields);
      await m.update(RepairForm, form.report_id, changes);
      Object.assign(form, changes);

      const approval: RepairApproval = {
        requestId: request.id,
        reason: request.reason,
        requestedByName: displayName(request.requestedBy),
        approvedById: user.id,
        approvedByName: displayName(user) ?? user.id,
        approvedAt: new Date().toISOString(),
      };
      versionNo = await this.appendVersion(
        m, form, RepairFormVersionEvent.EDIT_APPROVED, user,
        buildSnapshot(ticket, form, form.repairformAgent, approval), request.id,
      );
      await m.update(RepairFormEditRequest, request.id, {
        status: RepairEditRequestStatus.APPROVED,
        decidedBy: user,
        decidedAt: new Date(),
        decisionNote: dto.note ?? null,
        resultVersionNo: versionNo,
      });
    });

    await this.postChat(
      user,
      ticketId,
      `ยืนยันการแก้ไขใบแจ้งซ่อมแล้ว (ฉบับที่ ${versionNo})${dto.note ? `\nหมายเหตุ: ${dto.note}` : ''}\n${this.frontendBase()}/ticket/${ticketId}/repair-form/report`,
    );
    return this.getForTicket(user, ticketId);
  }

  /** ไม่ยืนยัน: rejects the request; the form stays as it is. */
  async rejectEditRequest(user: User, ticketId: number, requestId: string, dto: DecideEditRequestDto) {
    await this.dataSource.transaction(async (m) => {
      const { request } = await this.loadDecision(m, user, ticketId, requestId);
      await m.update(RepairFormEditRequest, request.id, {
        status: RepairEditRequestStatus.REJECTED,
        decidedBy: user,
        decidedAt: new Date(),
        decisionNote: dto.note ?? null,
      });
    });

    await this.postChat(
      user,
      ticketId,
      `ไม่ยืนยันคำขอแก้ไขใบแจ้งซ่อม${dto.note ? `\nหมายเหตุ: ${dto.note}` : ''}\n${this.frontendBase()}/ticket/${ticketId}/repair-form/report`,
    );
    return this.getForTicket(user, ticketId);
  }

  // ---------------------------------------------------------------- helpers

  private async buildView(user: User, ticket: Ticket) {
    const form = ticket.repair_form;
    const [versions, pending] = form
      ? await Promise.all([
          this.versions.find({ where: { form: { report_id: form.report_id } }, order: { versionNo: 'ASC' } }),
          this.editRequests.findOne({
            where: { form: { report_id: form.report_id }, status: RepairEditRequestStatus.PENDING },
            relations: ['requestedBy'],
          }),
        ])
      : [[], null];
    return toRepairFormView({ user, ticket, versions, pending });
  }

  /** Locks the ticket row for the rest of the transaction, then loads it with the repair relations. */
  private async lockTicket(m: EntityManager, ticketId: number) {
    const locked = await m.findOne(Ticket, { where: { id: ticketId }, lock: { mode: 'pessimistic_write' } });
    if (!locked) throw new NotFoundException('Ticket not found');
    const ticket = await m.findOne(Ticket, { where: { id: ticketId }, relations: REPAIR_TICKET_RELATIONS });
    if (!ticket) throw new NotFoundException('Ticket not found');
    return ticket;
  }

  private requireForm(ticket: Ticket) {
    if (!ticket.repair_form) throw new NotFoundException(REPAIR_MSG.noForm);
    return ticket.repair_form;
  }

  private async requireFormOf(ticketId: number) {
    const ticket = await this.tickets.findOne({ where: { id: ticketId }, relations: ['repair_form'] });
    if (!ticket?.repair_form) throw new NotFoundException(REPAIR_MSG.noForm);
    return ticket.repair_form;
  }

  private async requireRequest(m: EntityManager, form: RepairForm, requestId: string) {
    const request = await m.findOne(RepairFormEditRequest, {
      where: { id: requestId, form: { report_id: form.report_id } },
      relations: ['requestedBy'],
    });
    if (!request) throw new NotFoundException(REPAIR_MSG.noRequest);
    return request;
  }

  /** Shared checks for approve/reject: viewer, request exists and is pending, caller may decide. */
  private async loadDecision(m: EntityManager, user: User, ticketId: number, requestId: string) {
    const ticket = await this.lockTicket(m, ticketId);
    if (!canViewRepairForm(user, ticket)) throw new ForbiddenException(REPAIR_MSG.view);
    const form = this.requireForm(ticket);
    const request = await this.requireRequest(m, form, requestId);
    if (request.status !== RepairEditRequestStatus.PENDING) throw new ConflictException(REPAIR_MSG.notPending);
    const signerId = form.repairformAgent?.signedBy?.id;
    if (!canDecideRepairEdit(user, ticket, signerId, request.requestedBy?.id)) {
      throw new ForbiddenException(REPAIR_MSG.decide);
    }
    return { ticket, form, request };
  }

  private async requireSignature(user: User) {
    const signature = await this.signatures.getForSigning(user.id);
    if (!signature) throw new BadRequestException(REPAIR_MSG.noSignature);
    return signature;
  }

  private agentFields(dto: SaveRepairAgentDto) {
    return {
      operatorName: dto.operatorName,
      maintenanceDate: dto.maintenanceDate,
      isCompleted: dto.isCompleted,
      resultDetail: dto.resultDetail,
    };
  }

  private signatureFields(user: User, signature: { fileName: string; mimeType: string; sha256: string }) {
    return {
      signedBy: user,
      signedAt: new Date(),
      signatureFile: signature.fileName,
      signatureMime: signature.mimeType,
      signatureSha256: signature.sha256,
    };
  }

  /** Cross-field rules for the requester part, returning the values to store. */
  private checkedUserFields(dto: SaveRepairUserDto): RepairUserFields {
    if (!dto.phoneTel && !dto.extensionTel) throw new BadRequestException(REPAIR_MSG.phone);
    const types = dto.problemTypes ?? [];
    if (types.includes(RepairProblemType.SOFTWARE) && !dto.softwareDetail) {
      throw new BadRequestException(REPAIR_MSG.software);
    }
    if (types.includes(RepairProblemType.OTHER) && !dto.otherDetail) {
      throw new BadRequestException(REPAIR_MSG.other);
    }
    return {
      position: dto.position,
      department: dto.department,
      phoneTel: dto.phoneTel ?? null,
      extensionTel: dto.extensionTel ?? null,
      assetCode: dto.assetCode ?? null,
      problemTypes: [...types],
      softwareDetail: types.includes(RepairProblemType.SOFTWARE) ? (dto.softwareDetail ?? null) : null,
      otherDetail: types.includes(RepairProblemType.OTHER) ? (dto.otherDetail ?? null) : null,
    };
  }

  private toFormColumns(fields: RepairUserFields) {
    return {
      position: fields.position,
      department: fields.department,
      Phone_tel: fields.phoneTel,
      teble_tel: fields.extensionTel,
      asset_code: fields.assetCode,
      problemTypes: fields.problemTypes,
      softwareDetail: fields.softwareDetail,
      otherDetail: fields.otherDetail,
    };
  }

  /**
   * Appends the next frozen version. `snapshot.approval === undefined` means "carry the approval line
   * of the previous version forward". Returns the new version number.
   */
  private async appendVersion(
    m: EntityManager,
    form: RepairForm,
    event: RepairFormVersionEvent,
    actor: User,
    snapshot: RepairSnapshotDraft,
    approvedRequestId: string | null = null,
  ) {
    const last = await m.findOne(RepairFormVersion, {
      where: { form: { report_id: form.report_id } },
      order: { versionNo: 'DESC' },
    });
    const frozen: RepairSnapshot = {
      ...snapshot,
      approval: snapshot.approval === undefined ? (parseSnapshot(last?.snapshot)?.approval ?? null) : snapshot.approval,
    };
    const versionNo = (last?.versionNo ?? 0) + 1;
    const prevHash = last?.contentHash ?? null;
    const createdAt = new Date();
    const text = canonicalJson(frozen);
    const contentHash = computeVersionHash({ versionNo, event, actorId: actor.id, createdAt, snapshot: text, prevHash });

    await m.save(
      RepairFormVersion,
      m.create(RepairFormVersion, {
        form: { report_id: form.report_id } as RepairForm,
        versionNo,
        event,
        actor,
        actorRef: actor.id,
        approvedRequestId,
        snapshot: text,
        prevHash,
        contentHash,
        createdAt,
      }),
    );
    await m.update(RepairForm, form.report_id, { currentVersion: versionNo });
    form.currentVersion = versionNo;
    return versionNo;
  }

  private frontendBase() {
    return (process.env.FRONTEND_URL || 'http://localhost:8080').replace(/\/+$/, '');
  }

  /** Posts a chat message; a failure is logged but never undoes the saved change. */
  private async postChat(user: User, ticketId: number, message: string) {
    try {
      await this.ticketMessages.createForTicket(user, ticketId, { message }, undefined);
    } catch (error) {
      this.logger.warn(`Could not post repair form message on ticket ${ticketId}: ${(error as Error).message}`);
    }
  }
}
