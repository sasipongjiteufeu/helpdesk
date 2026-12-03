import { validate } from 'class-validator';
import { plainToInstance } from 'class-transformer';
import {
  canDecideRepairEdit,
  canFillRepairForm,
  canManageRepairForm,
  canViewRepairForm,
} from 'src/ticket/ticket-permissions';
import { SaveRepairAgentDto } from './dto/save-repair-agent.dto';
import { SaveRepairUserDto } from './dto/save-repair-user.dto';
import { CreateEditRequestDto } from './dto/create-edit-request.dto';
import { DecideEditRequestDto } from './dto/decide-edit-request.dto';

const actor = (id: string, role = 'AGENT') =>
  ({ id, name: id, email: `${id}@example.invalid`, roles: [{ name: role }] }) as any;

const OWNER = actor('owner', 'USER');
const PRIMARY = actor('primary');
const COLLAB = actor('collab');
const FORMER = actor('former');
const OTHER = actor('other');
const INTRUDER = actor('intruder', 'USER');
const ADMIN = actor('admin', 'ADMIN');

const ticket = (over: any = {}) =>
  ({
    status: 'IN_PROGRESS',
    createdBy: OWNER,
    assignedTo: PRIMARY,
    participants: [
      { isActive: true, agent: COLLAB },
      { isActive: false, agent: FORMER },
    ],
    ...over,
  }) as any;

describe('repair form permissions', () => {
  it.each([
    ['OWNER', OWNER, true, false, true],
    ['PRIMARY', PRIMARY, true, true, false],
    ['COLLAB', COLLAB, true, true, false],
    ['FORMER', FORMER, false, false, false],
    ['OTHER', OTHER, false, false, false],
    ['INTRUDER', INTRUDER, false, false, false],
    ['ADMIN', ADMIN, true, true, false],
  ])('%s: view=%s manage=%s fill=%s', (_label, user, view, manage, fill) => {
    expect(canViewRepairForm(user, ticket())).toBe(view);
    expect(canManageRepairForm(user, ticket())).toBe(manage);
    expect(canFillRepairForm(user, ticket())).toBe(fill);
  });

  it('a collaborator without the AGENT role cannot manage', () => {
    const plain = actor('plain', 'USER');
    const t = ticket({ participants: [{ isActive: true, agent: plain }] });
    expect(canManageRepairForm(plain, t)).toBe(false);
  });

  describe('who decides an edit request', () => {
    it('only the signer while the signer is still on the ticket', () => {
      expect(canDecideRepairEdit(COLLAB, ticket(), 'collab', 'owner')).toBe(true);
      expect(canDecideRepairEdit(PRIMARY, ticket(), 'collab', 'owner')).toBe(false);
      expect(canDecideRepairEdit(ADMIN, ticket(), 'collab', 'owner')).toBe(false);
      expect(canDecideRepairEdit(OTHER, ticket(), 'collab', 'owner')).toBe(false);
    });

    it('the assignee or an admin when the signer has left the ticket', () => {
      expect(canDecideRepairEdit(PRIMARY, ticket(), 'former', 'owner')).toBe(true);
      expect(canDecideRepairEdit(ADMIN, ticket(), 'former', 'owner')).toBe(true);
      expect(canDecideRepairEdit(COLLAB, ticket(), 'former', 'owner')).toBe(false);
      expect(canDecideRepairEdit(FORMER, ticket(), 'former', 'owner')).toBe(false);
    });

    it('the assignee or an admin when no signer is known', () => {
      expect(canDecideRepairEdit(PRIMARY, ticket(), null, 'owner')).toBe(true);
      expect(canDecideRepairEdit(ADMIN, ticket(), null, 'owner')).toBe(true);
    });

    it('never the requester, even if they signed', () => {
      // An agent who owns the ticket, is assigned and signed it.
      const selfTicket = ticket({ createdBy: PRIMARY });
      expect(canDecideRepairEdit(PRIMARY, selfTicket, 'primary', 'primary')).toBe(false);
      expect(canDecideRepairEdit(ADMIN, selfTicket, 'primary', 'primary')).toBe(true);
    });
  });
});

describe('repair form request validation', () => {
  const errorsOf = async (cls: any, body: any) =>
    (await validate(plainToInstance(cls, body) as object)).map((e) => e.property);

  const validAgent = {
    operatorName: ' สมชาย ใจดี ',
    maintenanceDate: '2026-12-03',
    isCompleted: false,
    resultDetail: 'ต้องเปลี่ยน power supply',
  };
  const validUser = {
    position: 'อาจารย์',
    department: 'คณะวิทยาศาสตร์',
    phoneTel: '081-234-5678',
    extensionTel: '',
    problemTypes: ['COMPUTER', 'SOFTWARE'],
    softwareDetail: 'Microsoft Word',
  };

  it('accepts a valid agent part and trims the operator name', async () => {
    const dto = plainToInstance(SaveRepairAgentDto, validAgent);
    expect(await validate(dto)).toHaveLength(0);
    expect(dto.operatorName).toBe('สมชาย ใจดี');
  });

  it.each([
    ['maintenanceDate', '2026-02-30'],
    ['maintenanceDate', '03/12/2026'],
    ['operatorName', '   '],
    ['resultDetail', 'ก'.repeat(601)],
    ['resultDetail', '  '],
    ['isCompleted', 'yes'],
  ])('rejects agent %s = %j', async (field, value) => {
    expect(await errorsOf(SaveRepairAgentDto, { ...validAgent, [field]: value })).toContain(field);
  });

  it('accepts a valid user part and normalises phones', async () => {
    const dto = plainToInstance(SaveRepairUserDto, validUser);
    expect(await validate(dto)).toHaveLength(0);
    expect(dto.phoneTel).toBe('0812345678');
    expect(dto.extensionTel).toBeNull();
  });

  it.each([
    ['phoneTel', '081234567890'],
    ['phoneTel', 'abc'],
    ['problemTypes', []],
    ['problemTypes', ['FOO']],
    ['problemTypes', ['COMPUTER', 'COMPUTER']],
    ['position', '   '],
    ['department', 'ก'.repeat(161)],
    ['assetCode', 'x'.repeat(31)],
    ['softwareDetail', 'x'.repeat(201)],
  ])('rejects user %s = %j', async (field, value) => {
    expect(await errorsOf(SaveRepairUserDto, { ...validUser, [field]: value })).toContain(field);
  });

  it('requires a reason of at most 500 characters for an edit request', async () => {
    expect(await errorsOf(CreateEditRequestDto, { ...validUser, reason: 'เบอร์ผิด' })).toHaveLength(0);
    expect(await errorsOf(CreateEditRequestDto, { ...validUser, reason: '  ' })).toContain('reason');
    expect(await errorsOf(CreateEditRequestDto, { ...validUser, reason: 'x'.repeat(501) })).toContain('reason');
    expect(await errorsOf(CreateEditRequestDto, validUser)).toContain('reason');
  });

  it('allows an optional decision note of at most 500 characters', async () => {
    expect(await errorsOf(DecideEditRequestDto, {})).toHaveLength(0);
    expect(await errorsOf(DecideEditRequestDto, { note: 'ข้อมูลเดิมถูกต้อง' })).toHaveLength(0);
    expect(await errorsOf(DecideEditRequestDto, { note: 'x'.repeat(501) })).toContain('note');
  });
});

describe('who is waited on for an edit request', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { repairEditDeciders } = require('src/ticket/ticket-permissions');

  it('the signer while they are still on the ticket', () => {
    expect(repairEditDeciders(ticket(), 'collab', 'owner')).toBe('SIGNER');
  });

  it('the assignee or an admin when the signer left', () => {
    expect(repairEditDeciders(ticket(), 'former', 'owner')).toBe('ASSIGNEE_OR_ADMIN');
  });

  it('only another admin when the requester is the signer and the assignee', () => {
    const selfTicket = ticket({ createdBy: PRIMARY });
    expect(repairEditDeciders(selfTicket, 'primary', 'primary')).toBe('ADMIN_ONLY');
  });
});
