import { User } from 'src/user/entities/user.entity';
import { RoleEnum } from 'src/role/entities/role.enum';
import { hasAnyRole, hasRole } from 'src/auth/role.utile';
import { Ticket, TicketStatus } from './entities/ticket.entity';
import { TicketParticipant } from './entities/ticket-participant.entity';

// The minimal ticket data the permission checks need (load these relations before calling).
type TicketAccessContext = Pick<Ticket, 'createdBy' | 'assignedTo' | 'status'> & {
  participants?: TicketParticipant[];
};

/** True when the user created the ticket. */
export function isTicketOwner(user: User, ticket: TicketAccessContext) {
  return ticket.createdBy?.id === user.id;
}

/** True when the user is the primary agent the ticket is assigned to. */
export function isTicketAssignedAgent(user: User, ticket: TicketAccessContext) {
  return ticket.assignedTo?.id === user.id;
}

/** True when the user is an ACTIVE collaborator (extra agent) on the ticket. */
export function isTicketParticipant(user: User, ticket: TicketAccessContext) {
  return (ticket.participants ?? []).some(
    (participant) => participant.isActive && participant.agent?.id === user.id,
  );
}

/** View ticket detail / read messages (agents can browse queue tickets). */
export function canAccessTicket(user: User, ticket: TicketAccessContext) {
  if (hasRole(user, RoleEnum.ADMIN)) return true;
  if (isTicketOwner(user, ticket)) return true;
  if (isTicketAssignedAgent(user, ticket)) return true;
  if (isTicketParticipant(user, ticket)) return true;

  return hasAnyRole(user, [RoleEnum.AGENT]);
}

/** Reply, change status, manage tags — owner, primary agent, collaborators, admin. */
export function canActOnTicket(user: User, ticket: TicketAccessContext) {
  if (hasRole(user, RoleEnum.ADMIN)) return true;
  if (isTicketOwner(user, ticket)) return true;
  if (isTicketAssignedAgent(user, ticket)) return true;
  if (isTicketParticipant(user, ticket)) return true;
  return false;
}

/** Only the primary assigned agent may add/remove collaborators. */
export function canManageTicketParticipants(user: User, ticket: TicketAccessContext) {
  return (
    hasRole(user, RoleEnum.AGENT) &&
    Boolean(ticket.assignedTo) &&
    isTicketAssignedAgent(user, ticket)
  );
}

/** Self-join is no longer allowed — owner must add collaborators. */
export function canJoinTicket(_user: User, _ticket: TicketAccessContext) {
  return false;
}

/** True when the user has the AGENT role. */
export function userHasAgentRole(user: User) {
  return hasRole(user, RoleEnum.AGENT);
}

/**
 * View/print the repair form: admin, owner, assigned agent or active collaborator. Unlike
 * canAccessTicket there is NO "any agent" fallback, because the form holds phone numbers.
 */
export function canViewRepairForm(user: User, ticket: TicketAccessContext) {
  return (
    hasRole(user, RoleEnum.ADMIN) ||
    isTicketOwner(user, ticket) ||
    isTicketAssignedAgent(user, ticket) ||
    isTicketParticipant(user, ticket)
  );
}

/** Create or re-sign the agent part (Section 3): admin, or an AGENT who is the assignee or an active collaborator. */
export function canManageRepairForm(user: User, ticket: TicketAccessContext) {
  if (hasRole(user, RoleEnum.ADMIN)) return true;
  return (
    hasRole(user, RoleEnum.AGENT) &&
    (isTicketAssignedAgent(user, ticket) || isTicketParticipant(user, ticket))
  );
}

/** Fill the requester part (Sections 1-2) or ask for an edit: the ticket owner only. */
export function canFillRepairForm(user: User, ticket: TicketAccessContext) {
  return isTicketOwner(user, ticket);
}

/**
 * Approve/reject a requester's edit request. `signerId` = who signed the current Section 3,
 * `requesterId` = who asked. While the signer is still the assignee or an active collaborator only the
 * signer decides; otherwise the assignee or an admin. The requester never decides their own request.
 */
export function canDecideRepairEdit(
  user: User,
  ticket: TicketAccessContext,
  signerId: string | null | undefined,
  requesterId: string | null | undefined,
) {
  if (requesterId && user.id === requesterId) return false;
  if (repairEditDeciders(ticket, signerId, requesterId) === 'SIGNER') return user.id === signerId;
  return hasRole(user, RoleEnum.ADMIN) || (hasRole(user, RoleEnum.AGENT) && isTicketAssignedAgent(user, ticket));
}

/**
 * Who an edit request is waiting on (same rule as canDecideRepairEdit, for messages):
 * - SIGNER: the signer is still on the ticket and is not the requester;
 * - ASSIGNEE_OR_ADMIN: otherwise, when the assignee is someone other than the requester;
 * - ADMIN_ONLY: the requester is the signer/assignee themselves, so only another admin can decide.
 */
export function repairEditDeciders(
  ticket: TicketAccessContext,
  signerId: string | null | undefined,
  requesterId: string | null | undefined,
): 'SIGNER' | 'ASSIGNEE_OR_ADMIN' | 'ADMIN_ONLY' {
  const signerOnTicket =
    Boolean(signerId) &&
    signerId !== requesterId &&
    (ticket.assignedTo?.id === signerId ||
      (ticket.participants ?? []).some((p) => p.isActive && p.agent?.id === signerId));
  if (signerOnTicket) return 'SIGNER';
  if (ticket.assignedTo && ticket.assignedTo.id !== requesterId) return 'ASSIGNEE_OR_ADMIN';
  return 'ADMIN_ONLY';
}

/** Collaborators can only be added while the ticket is not yet RESOLVED. */
export function ticketAllowsAddingParticipants(ticket: TicketAccessContext) {
  return ticket.status !== TicketStatus.RESOLVED;
}
