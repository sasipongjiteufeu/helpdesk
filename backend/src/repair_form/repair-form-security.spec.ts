import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { RepairFormService } from './repair_form.service';
import { RepairForm } from './entities/repair_form.entity';
import { RepairFormAgent } from './entities/repair_form_agent.entity';
import { RepairFormVersion } from './entities/repair-form-version.entity';
import { RepairFormEditRequest } from './entities/repair-form-edit-request.entity';
import { Ticket } from 'src/ticket/entities/ticket.entity';
import { toDateOnly } from './repair-form.view';

const actor = (id: string, role = 'AGENT') =>
  ({ id, name: id, email: `${id}@example.invalid`, roles: [{ name: role }] }) as any;

const OWNER = actor('owner', 'USER');
const PRIMARY = actor('primary');
const COLLAB = actor('collab');
const OTHER = actor('other');
const INTRUDER = actor('intruder', 'USER');
const ADMIN = actor('admin', 'ADMIN');

const SIG = { fileName: 'sig-file.png', mimeType: 'image/png', sha256: 'a'.repeat(64) };
const validAgent = { operatorName: 'นายช่าง', maintenanceDate: '2026-12-03', isCompleted: true, resultDetail: 'เปลี่ยนสาย LAN' };
const validUser = {
  position: 'อาจารย์',
  department: 'คณะวิทยาศาสตร์',
  phoneTel: '0812345678',
  extensionTel: null,
  assetCode: null,
  problemTypes: ['COMPUTER'],
  softwareDetail: null,
  otherDetail: null,
} as any;

const ticketFixture = (over: any = {}) => ({
  id: 7,
  title: 'คอมเปิดไม่ติด',
  detail: 'กดปุ่มแล้วไม่มีไฟ',
  status: 'IN_PROGRESS',
  tel: '0899999999',
  createdAt: new Date('2026-12-01T09:00:00Z'),
  createdBy: OWNER,
  assignedTo: PRIMARY,
  participants: [{ isActive: true, agent: COLLAB }],
  repair_form: null,
  ...over,
});

/** Service wired to an in-memory fake of the repositories and the transaction manager. */
function setup(t: any, opts: { signature?: any } = {}) {
  const versions: any[] = [];
  const requests: any[] = [];
  const signature = opts.signature === undefined ? SIG : opts.signature;

  const findRequest = (where: any) =>
    requests.find((r) => (where.id ? r.id === where.id : r.status === where.status)) ?? null;

  const manager = {
    findOne: jest.fn(async (cls: any, o: any) => {
      if (cls === Ticket) return t;
      if (cls === RepairFormVersion) return [...versions].sort((a, b) => b.versionNo - a.versionNo)[0] ?? null;
      if (cls === RepairFormEditRequest) return findRequest(o.where);
      return null;
    }),
    create: jest.fn((_cls: any, v: any) => ({ ...v })),
    save: jest.fn(async (cls: any, v: any) => {
      if (cls === RepairFormAgent) return Object.assign(v, { id: v.id ?? 'agent-new' });
      if (cls === RepairForm) return Object.assign(v, { report_id: v.report_id ?? 'form-new' });
      if (cls === RepairFormVersion) { versions.push(v); return v; }
      if (cls === RepairFormEditRequest) { const row = Object.assign(v, { id: `req-${requests.length + 1}` }); requests.push(row); return row; }
      return v;
    }),
    update: jest.fn(async (cls: any, id: any, partial: any) => {
      if (cls === Ticket && partial.repair_form) t.repair_form = partial.repair_form;
      if (cls === RepairForm && t.repair_form) Object.assign(t.repair_form, partial);
      if (cls === RepairFormAgent && t.repair_form) Object.assign(t.repair_form.repairformAgent, partial);
      if (cls === RepairFormEditRequest) Object.assign(requests.find((r) => r.id === id), partial);
    }),
  };

  const tickets = { findOne: jest.fn(async () => t) };
  const versionRepo = {
    find: jest.fn(async () => [...versions].sort((a, b) => a.versionNo - b.versionNo)),
    findOne: jest.fn(async (o: any) => versions.find((v) => v.versionNo === o.where.versionNo) ?? null),
  };
  const requestRepo = {
    findOne: jest.fn(async (o: any) => findRequest(o.where)),
    find: jest.fn(async () => [...requests]),
  };
  const signatures = { getForSigning: jest.fn(async () => signature), resolveVerifiedFile: jest.fn() };
  const dataSource = { transaction: jest.fn(async (cb: any) => cb(manager)) };
  const ticketMessages = { createForTicket: jest.fn().mockResolvedValue({}) };
  const service: RepairFormService = Reflect.construct(RepairFormService, [
    tickets, versionRepo, requestRepo, signatures, dataSource, ticketMessages,
  ]);
  return { service, manager, versions, requests, ticketMessages, signatures, t };
}

/** A ticket whose form was created by PRIMARY and (optionally) submitted by the owner. */
async function withForm(over: any = {}, opts: { submitted?: boolean } = {}) {
  const ctx = setup(ticketFixture(over));
  // Create while IN_PROGRESS, then apply the requested status.
  const status = ctx.t.status;
  ctx.t.status = 'IN_PROGRESS';
  await ctx.service.createForTicket(PRIMARY, 7, validAgent as any);
  if (opts.submitted) await ctx.service.submitUserPart(OWNER, 7, validUser);
  ctx.t.status = status;
  ctx.ticketMessages.createForTicket.mockClear();
  return ctx;
}

describe('RepairFormService: viewing', () => {
  it('blocks unrelated agents and users', async () => {
    const { service } = await withForm();
    await expect(service.getForTicket(OTHER, 7)).rejects.toThrow(ForbiddenException);
    await expect(service.getForTicket(INTRUDER, 7)).rejects.toThrow(ForbiddenException);
  });

  it('returns 404 for a missing ticket', async () => {
    const { service } = setup(null);
    await expect(service.getForTicket(OWNER, 7)).rejects.toThrow(NotFoundException);
  });

  it('never returns the ticket phone or signature file names', async () => {
    const { service } = await withForm({}, { submitted: true });
    const text = JSON.stringify(await service.getForTicket(OWNER, 7));
    expect(text).not.toContain('0899999999');
    expect(text).not.toContain('sig-file.png');
  });

  it('gives each role the right permissions', async () => {
    const { service } = await withForm();
    expect((await service.getForTicket(OWNER, 7)).permissions).toMatchObject({
      canCreate: false, canResign: false, canSubmitUser: true, canRequestEdit: false,
    });
    expect((await service.getForTicket(COLLAB, 7)).permissions).toMatchObject({
      canCreate: false, canResign: true, canSubmitUser: false,
    });
  });

  it('reports a tampered snapshot as BROKEN', async () => {
    const { service, versions } = await withForm({}, { submitted: true });
    expect((await service.getForTicket(OWNER, 7)).repairForm?.integrity).toBe('OK');
    versions[0].snapshot = versions[0].snapshot.replace('เปลี่ยนสาย LAN', 'อย่างอื่น');
    expect((await service.getForTicket(OWNER, 7)).repairForm?.integrity).toBe('BROKEN');
  });

  it('reports a deleted latest version as BROKEN', async () => {
    const { service, versions } = await withForm({}, { submitted: true });
    versions.pop();
    expect((await service.getForTicket(OWNER, 7)).repairForm?.integrity).toBe('BROKEN');
  });

  it('keeps the maintenance date as a plain date', () => {
    expect(toDateOnly(new Date(2026, 11, 3))).toBe('2026-12-03');
    expect(toDateOnly('2026-12-03')).toBe('2026-12-03');
  });
});

describe('RepairFormService: creating and signing', () => {
  it('blocks unrelated agents and the owner', async () => {
    for (const user of [OTHER, OWNER]) {
      const { service, manager } = setup(ticketFixture());
      await expect(service.createForTicket(user, 7, validAgent as any)).rejects.toThrow(ForbiddenException);
      expect(manager.save).not.toHaveBeenCalled();
    }
  });

  it('asks to take an unassigned ticket first', async () => {
    const { service } = setup(ticketFixture({ assignedTo: null }));
    await expect(service.createForTicket(ADMIN, 7, validAgent as any)).rejects.toThrow(BadRequestException);
  });

  it('rejects a new form on a RESOLVED ticket', async () => {
    const { service } = setup(ticketFixture({ status: 'RESOLVED' }));
    await expect(service.createForTicket(PRIMARY, 7, validAgent as any)).rejects.toThrow(BadRequestException);
  });

  it('requires a saved signature', async () => {
    const { service, manager } = setup(ticketFixture(), { signature: null });
    await expect(service.createForTicket(PRIMARY, 7, validAgent as any)).rejects.toThrow(BadRequestException);
    expect(manager.save).not.toHaveBeenCalled();
  });

  it('rejects a second form with 409', async () => {
    const { service } = await withForm();
    await expect(service.createForTicket(PRIMARY, 7, validAgent as any)).rejects.toThrow(ConflictException);
  });

  it('creates version 1, locks the ticket, links the form and posts the chat link', async () => {
    const { service, manager, versions, ticketMessages, t } = setup(ticketFixture());
    const view = await service.createForTicket(PRIMARY, 7, validAgent as any);

    expect(manager.findOne.mock.calls[0][1]).toMatchObject({ lock: { mode: 'pessimistic_write' } });
    expect(t.repair_form?.report_id).toBe('form-new');
    expect(versions).toHaveLength(1);
    expect(versions[0]).toMatchObject({ versionNo: 1, event: 'AGENT_SIGNED', actorRef: 'primary', prevHash: null });
    expect(versions[0].contentHash).toMatch(/^[0-9a-f]{64}$/);
    expect(view.repairForm).toMatchObject({ versionNo: 1, integrity: 'OK' });
    expect(view.repairForm?.snapshot?.agent).toMatchObject({
      operatorName: 'นายช่าง', signedById: 'primary', signatureSha256: SIG.sha256, maintenanceDate: '2026-12-03',
    });
    expect(ticketMessages.createForTicket).toHaveBeenCalledWith(
      PRIMARY, 7, { message: expect.stringContaining('/user/ticket/7/repair-form') }, undefined,
    );
  });

  it('keeps the form when the chat message fails', async () => {
    const { service, ticketMessages, versions } = setup(ticketFixture());
    ticketMessages.createForTicket.mockRejectedValue(new Error('chat down'));
    await expect(service.createForTicket(PRIMARY, 7, validAgent as any)).resolves.toBeDefined();
    expect(versions).toHaveLength(1);
  });

  it('re-signing by a collaborator creates a new chained version, also after RESOLVED', async () => {
    const { service, versions } = await withForm({ status: 'RESOLVED' });
    await service.resign(COLLAB, 7, { ...validAgent, resultDetail: 'เปลี่ยนการ์ดแลน' } as any);
    expect(versions).toHaveLength(2);
    expect(versions[1]).toMatchObject({ versionNo: 2, event: 'AGENT_SIGNED', actorRef: 'collab', prevHash: versions[0].contentHash });
    const view = await service.getForTicket(OWNER, 7);
    expect(view.repairForm?.snapshot?.agent).toMatchObject({ signedById: 'collab', resultDetail: 'เปลี่ยนการ์ดแลน' });
  });

  it('blocks re-signing by the owner or without a signature', async () => {
    const ctx = await withForm();
    await expect(ctx.service.resign(OWNER, 7, validAgent as any)).rejects.toThrow(ForbiddenException);
    ctx.signatures.getForSigning.mockResolvedValue(null);
    await expect(ctx.service.resign(PRIMARY, 7, validAgent as any)).rejects.toThrow(BadRequestException);
  });

  it('404s when re-signing without a form', async () => {
    const { service } = setup(ticketFixture());
    await expect(service.resign(PRIMARY, 7, validAgent as any)).rejects.toThrow(NotFoundException);
  });
});

describe('RepairFormService: the requester part', () => {
  it('lets only the owner submit, once', async () => {
    const { service, versions } = await withForm();
    await expect(service.submitUserPart(PRIMARY, 7, validUser)).rejects.toThrow(ForbiddenException);
    await expect(service.submitUserPart(ADMIN, 7, validUser)).rejects.toThrow(ForbiddenException);

    await service.submitUserPart(OWNER, 7, validUser);
    expect(versions[1]).toMatchObject({ versionNo: 2, event: 'USER_SUBMITTED', actorRef: 'owner', prevHash: versions[0].contentHash });
    const snapshot = (await service.getForTicket(OWNER, 7)).repairForm?.snapshot;
    expect(snapshot?.user).toMatchObject({ position: 'อาจารย์', phoneTel: '0812345678' });
    expect(snapshot?.user.submittedAt).toEqual(expect.any(String));

    await expect(service.submitUserPart(OWNER, 7, validUser)).rejects.toThrow(ConflictException);
  });

  it('allows the first submission on a RESOLVED ticket', async () => {
    const { service } = await withForm({ status: 'RESOLVED' });
    await expect(service.submitUserPart(OWNER, 7, validUser)).resolves.toBeDefined();
  });

  it('requires a phone and the detail for SOFTWARE and OTHER', async () => {
    const { service } = await withForm();
    for (const body of [
      { ...validUser, phoneTel: null, extensionTel: null },
      { ...validUser, problemTypes: ['SOFTWARE'] },
      { ...validUser, problemTypes: ['OTHER'] },
    ]) {
      await expect(service.submitUserPart(OWNER, 7, body)).rejects.toThrow(BadRequestException);
    }
  });

  it('drops detail text for unticked problem types', async () => {
    const { service } = await withForm();
    await service.submitUserPart(OWNER, 7, { ...validUser, softwareDetail: 'Word', otherDetail: 'เมาส์' });
    const snapshot = (await service.getForTicket(OWNER, 7)).repairForm?.snapshot;
    expect(snapshot?.user).toMatchObject({ softwareDetail: null, otherDetail: null });
  });
});

describe('RepairFormService: edit requests', () => {
  const change = { ...validUser, phoneTel: '0899990000', reason: 'เบอร์โทรเดิมผิด' };

  it('needs a submitted form, the owner, and only one pending request', async () => {
    const notSubmitted = await withForm();
    await expect(notSubmitted.service.createEditRequest(OWNER, 7, change)).rejects.toThrow(ConflictException);

    const { service, ticketMessages } = await withForm({}, { submitted: true });
    await expect(service.createEditRequest(PRIMARY, 7, change)).rejects.toThrow(ForbiddenException);
    const view = await service.createEditRequest(OWNER, 7, change);
    expect(view.pendingRequest).toMatchObject({ reason: 'เบอร์โทรเดิมผิด', proposed: { phoneTel: '0899990000' } });
    expect(view.permissions.canRequestEdit).toBe(false);
    expect(ticketMessages.createForTicket).toHaveBeenCalledWith(
      OWNER, 7, { message: expect.stringContaining('/agent/ticket/7') }, undefined,
    );
    await expect(service.createEditRequest(OWNER, 7, change)).rejects.toThrow(ConflictException);
  });

  it('validates the proposed values like a submission', async () => {
    const { service } = await withForm({}, { submitted: true });
    await expect(service.createEditRequest(OWNER, 7, { ...change, phoneTel: null })).rejects.toThrow(BadRequestException);
  });

  it('only the signer decides while still on the ticket; never the requester', async () => {
    const { service } = await withForm({}, { submitted: true });
    const { pendingRequest } = await service.createEditRequest(OWNER, 7, change);
    for (const user of [OWNER, COLLAB, ADMIN, OTHER]) {
      await expect(service.approveEditRequest(user, 7, pendingRequest!.id, {})).rejects.toThrow(ForbiddenException);
    }
    expect((await service.getForTicket(PRIMARY, 7)).permissions.canDecide).toBe(true);
    expect((await service.getForTicket(COLLAB, 7)).permissions.canDecide).toBe(false);
  });

  it('approving applies the change as a new EDIT_APPROVED version', async () => {
    const { service, versions, requests, ticketMessages } = await withForm({}, { submitted: true });
    const { pendingRequest } = await service.createEditRequest(OWNER, 7, change);
    const view = await service.approveEditRequest(PRIMARY, 7, pendingRequest!.id, { note: 'ตรวจสอบแล้ว' });

    expect(versions[2]).toMatchObject({
      versionNo: 3, event: 'EDIT_APPROVED', actorRef: 'primary', approvedRequestId: pendingRequest!.id,
      prevHash: versions[1].contentHash,
    });
    expect(view.repairForm).toMatchObject({ versionNo: 3, integrity: 'OK' });
    expect(view.repairForm?.snapshot?.user.phoneTel).toBe('0899990000');
    expect(view.repairForm?.snapshot?.approval).toMatchObject({ approvedById: 'primary', reason: 'เบอร์โทรเดิมผิด' });
    expect(view.pendingRequest).toBeNull();
    expect(requests[0]).toMatchObject({ status: 'APPROVED', resultVersionNo: 3, decisionNote: 'ตรวจสอบแล้ว' });
    expect(ticketMessages.createForTicket).toHaveBeenLastCalledWith(
      PRIMARY, 7, { message: expect.stringContaining('/ticket/7/repair-form/report') }, undefined,
    );
    await expect(service.approveEditRequest(PRIMARY, 7, pendingRequest!.id, {})).rejects.toThrow(ConflictException);
  });

  it('the approval line survives a later re-sign', async () => {
    const { service } = await withForm({}, { submitted: true });
    const { pendingRequest } = await service.createEditRequest(OWNER, 7, change);
    await service.approveEditRequest(PRIMARY, 7, pendingRequest!.id, {});
    const view = await service.resign(PRIMARY, 7, validAgent as any);
    expect(view.repairForm?.versionNo).toBe(4);
    expect(view.repairForm?.snapshot?.approval).toMatchObject({ approvedById: 'primary' });
  });

  it('rejecting leaves the form unchanged and tells the requester', async () => {
    const { service, versions, requests, ticketMessages } = await withForm({}, { submitted: true });
    const { pendingRequest } = await service.createEditRequest(OWNER, 7, change);
    await service.rejectEditRequest(PRIMARY, 7, pendingRequest!.id, { note: 'ข้อมูลเดิมถูกต้อง' });
    expect(versions).toHaveLength(2);
    expect(requests[0]).toMatchObject({ status: 'REJECTED', decisionNote: 'ข้อมูลเดิมถูกต้อง' });
    expect(ticketMessages.createForTicket).toHaveBeenLastCalledWith(
      PRIMARY, 7, { message: expect.stringMatching(/ข้อมูลเดิมถูกต้อง[\s\S]*\/ticket\/7\/repair-form\/report/) }, undefined,
    );
    expect((await service.getForTicket(OWNER, 7)).repairForm?.snapshot?.user.phoneTel).toBe('0812345678');
  });

  it('the assignee or an admin decides when the signer left the ticket', async () => {
    const ctx = await withForm({}, { submitted: true });
    const { pendingRequest } = await ctx.service.createEditRequest(OWNER, 7, change);
    ctx.t.assignedTo = COLLAB; // the signer (primary) is no longer on the ticket
    ctx.t.participants = [];
    await expect(ctx.service.approveEditRequest(ADMIN, 7, pendingRequest!.id, {})).resolves.toBeDefined();
  });

  it('only the requester cancels, and only while pending', async () => {
    const { service, requests } = await withForm({}, { submitted: true });
    const { pendingRequest } = await service.createEditRequest(OWNER, 7, change);
    await expect(service.cancelEditRequest(PRIMARY, 7, pendingRequest!.id)).rejects.toThrow(ForbiddenException);
    await service.cancelEditRequest(OWNER, 7, pendingRequest!.id);
    expect(requests[0].status).toBe('CANCELLED');
    await expect(service.cancelEditRequest(OWNER, 7, pendingRequest!.id)).rejects.toThrow(ConflictException);
  });

  it('404s for an unknown request', async () => {
    const { service } = await withForm({}, { submitted: true });
    await expect(service.approveEditRequest(PRIMARY, 7, 'missing', {})).rejects.toThrow(NotFoundException);
  });
});

describe('ticket delete with a repair form', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { TicketService } = require('src/ticket/ticket.service');
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { AppCacheService } = require('src/cache/app-cache.service');
  const build = (t: any) => {
    const repo = { findOne: jest.fn().mockResolvedValue(t), remove: jest.fn() };
    const svc = Reflect.construct(TicketService, [repo, ...Array.from({ length: 10 }, () => ({})), new AppCacheService()]);
    return { svc, repo };
  };

  it('blocks deleting a ticket that has a signed repair form, even for ADMIN', async () => {
    const { svc, repo } = build({ id: 7, status: 'OPEN', createdBy: { id: 'owner' }, assignedTo: null, images: [], repair_form: { report_id: 'form-1' } });
    await expect(svc.removeFor(ADMIN, 7)).rejects.toThrow(ConflictException);
    expect(repo.remove).not.toHaveBeenCalled();
  });

  it('still deletes a ticket without a form', async () => {
    const { svc, repo } = build({ id: 7, status: 'OPEN', createdBy: { id: 'owner' }, assignedTo: null, images: [], repair_form: null });
    await expect(svc.removeFor(ADMIN, 7)).resolves.toEqual({ ok: true });
    expect(repo.remove).toHaveBeenCalled();
  });
});

describe('pending request tells who must decide', () => {
  it('names the signer, or says only another admin can decide on a self-request', async () => {
    const normal = await withForm({}, { submitted: true });
    const { pendingRequest } = await normal.service.createEditRequest(OWNER, 7, { ...validUser, reason: 'เบอร์ผิด' });
    expect(pendingRequest).toMatchObject({ awaiting: 'SIGNER', signerName: 'primary' });

    // One account is owner, assignee and signer (the case seen in testing).
    const self = setup(ticketFixture({ createdBy: PRIMARY }));
    await self.service.createForTicket(PRIMARY, 7, validAgent as any);
    await self.service.submitUserPart(PRIMARY, 7, validUser);
    const view = await self.service.createEditRequest(PRIMARY, 7, { ...validUser, reason: 'เบอร์ผิด' });
    expect(view.pendingRequest).toMatchObject({ awaiting: 'ADMIN_ONLY' });
    expect(view.permissions).toMatchObject({ canDecide: false, canCancelRequest: true });
    expect((await self.service.getForTicket(ADMIN, 7)).permissions.canDecide).toBe(true);
  });
});
