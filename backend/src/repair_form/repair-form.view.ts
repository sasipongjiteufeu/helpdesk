import { Ticket, TicketStatus } from 'src/ticket/entities/ticket.entity';
import { User } from 'src/user/entities/user.entity';
import {
  canDecideRepairEdit,
  canFillRepairForm,
  canManageRepairForm,
  repairEditDeciders,
} from 'src/ticket/ticket-permissions';
import { RepairForm } from './entities/repair_form.entity';
import { RepairFormAgent } from './entities/repair_form_agent.entity';
import { RepairFormVersion } from './entities/repair-form-version.entity';
import { RepairFormEditRequest } from './entities/repair-form-edit-request.entity';
import { RepairFormVersionEvent, RepairProblemType } from './entities/repair-problem-type.enum';
import { verifyChain } from './repair-form-integrity';

/** Relations loaded whenever a ticket is read for repair form work. */
export const REPAIR_TICKET_RELATIONS = [
  'createdBy',
  'assignedTo',
  'participants',
  'participants.agent',
  'repair_form',
  'repair_form.repairformAgent',
  'repair_form.repairformAgent.signedBy',
];

/** The requester part as entered (camelCase API shape). */
export interface RepairUserFields {
  position: string | null;
  department: string | null;
  phoneTel: string | null;
  extensionTel: string | null;
  assetCode: string | null;
  problemTypes: RepairProblemType[];
  softwareDetail: string | null;
  otherDetail: string | null;
}

/** Approval line printed on the report after an edit request was approved. */
export interface RepairApproval {
  requestId: string;
  reason: string;
  requestedByName: string | null;
  approvedById: string;
  approvedByName: string;
  approvedAt: string;
}

/** Everything the report prints, frozen in a version. Dates are ISO strings. */
export interface RepairSnapshot {
  ticket: { id: number; title: string; detail: string; createdAt: string; requesterName: string };
  user: RepairUserFields & { submittedAt: string | null };
  agent: {
    operatorName: string;
    maintenanceDate: string;
    isCompleted: boolean;
    resultDetail: string;
    signedById: string | null;
    signedByName: string | null;
    signedAt: string | null;
    signatureSha256: string | null;
    signatureMime: string | null;
  };
  approval: RepairApproval | null;
}

/** Response of GET /tickets/:id/repair-form. */
export interface RepairFormView {
  ticket: { id: number; title: string; status: TicketStatus };
  repairForm: null | {
    versionNo: number;
    event: RepairFormVersionEvent | null;
    versionCreatedAt: Date | null;
    contentHash: string | null;
    integrity: 'OK' | 'BROKEN';
    snapshot: RepairSnapshot | null;
  };
  pendingRequest: null | {
    id: string;
    reason: string;
    proposed: RepairUserFields;
    createdAt: Date;
    requestedBy: { id: string; name: string } | null;
    // Who must decide: the signer, the assignee or an admin, or only another admin (self-request).
    awaiting: 'SIGNER' | 'ASSIGNEE_OR_ADMIN' | 'ADMIN_ONLY';
    signerName: string | null;
    assigneeName: string | null;
  };
  permissions: {
    canCreate: boolean;
    canResign: boolean;
    canSubmitUser: boolean;
    canRequestEdit: boolean;
    canCancelRequest: boolean;
    canDecide: boolean;
  };
}

/** Display name of a user (name, falling back to e-mail). */
export function displayName(user: Pick<User, 'name' | 'email'> | null | undefined): string | null {
  if (!user) return null;
  return user.name || user.email || null;
}

/** A plain YYYY-MM-DD date. Strings pass through; Dates use their LOCAL calendar day (no UTC shift). */
export function toDateOnly(value: string | Date): string {
  if (typeof value === 'string') return value.slice(0, 10);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
}

const iso = (value: Date | string | null | undefined) => (value ? new Date(value).toISOString() : null);

/** The current requester values of a form entity in API shape. */
export function userFieldsOf(form: RepairForm): RepairUserFields {
  return {
    position: form.position ?? null,
    department: form.department ?? null,
    phoneTel: form.Phone_tel ?? null,
    extensionTel: form.teble_tel ?? null,
    assetCode: form.asset_code ?? null,
    problemTypes: [...(form.problemTypes ?? [])],
    softwareDetail: form.softwareDetail ?? null,
    otherDetail: form.otherDetail ?? null,
  };
}

/** A snapshot before freezing: `approval` undefined means "carry over the previous version's approval". */
export type RepairSnapshotDraft = Omit<RepairSnapshot, 'approval'> & { approval: RepairApproval | null | undefined };

/** Builds the snapshot from the current ticket, requester part and agent part. */
export function buildSnapshot(
  ticket: Ticket,
  form: RepairForm,
  agent: RepairFormAgent,
  approval: RepairApproval | null | undefined,
): RepairSnapshotDraft {
  return {
    ticket: {
      id: ticket.id,
      title: ticket.title,
      detail: ticket.detail,
      createdAt: iso(ticket.createdAt) as string,
      requesterName: displayName(ticket.createdBy) ?? '',
    },
    user: { ...userFieldsOf(form), submittedAt: iso(form.submittedAt) },
    agent: {
      operatorName: agent.operatorName,
      maintenanceDate: toDateOnly(agent.maintenanceDate),
      isCompleted: Boolean(agent.isCompleted),
      resultDetail: agent.resultDetail,
      signedById: agent.signedBy?.id ?? null,
      signedByName: displayName(agent.signedBy),
      signedAt: iso(agent.signedAt),
      signatureSha256: agent.signatureSha256 ?? null,
      signatureMime: agent.signatureMime ?? null,
    },
    approval,
  };
}

/** Parses a stored snapshot; null when it is not valid JSON (treated as tampering). */
export function parseSnapshot(text: string | null | undefined): RepairSnapshot | null {
  if (!text) return null;
  try {
    return JSON.parse(text) as RepairSnapshot;
  } catch {
    return null;
  }
}

/** Builds the API view: latest frozen version, integrity check, pending request and what the caller may do. */
export function toRepairFormView(input: {
  user: User;
  ticket: Ticket;
  versions: RepairFormVersion[];
  pending: RepairFormEditRequest | null;
}): RepairFormView {
  const { user, ticket, versions, pending } = input;
  const form = ticket.repair_form ?? null;
  const agent = form?.repairformAgent ?? null;
  const sorted = [...versions].sort((a, b) => a.versionNo - b.versionNo);
  const latest = sorted[sorted.length - 1] ?? null;
  const snapshot = parseSnapshot(latest?.snapshot);

  // The chain must verify, end at the version the form points to, and the latest snapshot must parse.
  const integrity: 'OK' | 'BROKEN' =
    form && latest && snapshot && verifyChain(sorted) === 'OK' && latest.versionNo === form.currentVersion
      ? 'OK'
      : 'BROKEN';

  const manage = canManageRepairForm(user, ticket);
  const fill = canFillRepairForm(user, ticket);
  const submitted = Boolean(form?.submittedAt);

  return {
    ticket: { id: ticket.id, title: ticket.title, status: ticket.status },
    repairForm: form
      ? {
          versionNo: latest?.versionNo ?? 0,
          event: latest?.event ?? null,
          versionCreatedAt: latest?.createdAt ?? null,
          contentHash: latest?.contentHash ?? null,
          integrity,
          snapshot,
        }
      : null,
    pendingRequest: pending
      ? {
          id: pending.id,
          reason: pending.reason,
          proposed: (parseSnapshot(pending.proposed) as unknown as RepairUserFields) ?? null,
          createdAt: pending.createdAt,
          requestedBy: pending.requestedBy
            ? { id: pending.requestedBy.id, name: displayName(pending.requestedBy) ?? '' }
            : null,
          awaiting: repairEditDeciders(ticket, agent?.signedBy?.id, pending.requestedBy?.id),
          signerName: displayName(agent?.signedBy),
          assigneeName: displayName(ticket.assignedTo),
        }
      : null,
    permissions: {
      canCreate: !form && manage && Boolean(ticket.assignedTo) && ticket.status !== TicketStatus.RESOLVED,
      canResign: Boolean(form) && manage,
      canSubmitUser: Boolean(form) && fill && !submitted,
      canRequestEdit: Boolean(form) && fill && submitted && !pending,
      canCancelRequest: Boolean(pending) && pending?.requestedBy?.id === user.id,
      canDecide:
        Boolean(pending) &&
        canDecideRepairEdit(user, ticket, agent?.signedBy?.id, pending?.requestedBy?.id),
    },
  };
}
