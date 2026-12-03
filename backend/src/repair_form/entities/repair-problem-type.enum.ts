/** Problem categories of Section 2 of the ARIT repair form (ticked by the requester). */
export enum RepairProblemType {
  COMPUTER = 'COMPUTER',
  MONITOR = 'MONITOR',
  INTERNET = 'INTERNET',
  PRINTER = 'PRINTER',
  SOFTWARE = 'SOFTWARE',
  OTHER = 'OTHER',
}

/** What created a frozen version of a repair form. */
export enum RepairFormVersionEvent {
  AGENT_SIGNED = 'AGENT_SIGNED',
  USER_SUBMITTED = 'USER_SUBMITTED',
  EDIT_APPROVED = 'EDIT_APPROVED',
}

/** Lifecycle of a requester's edit request. */
export enum RepairEditRequestStatus {
  PENDING = 'PENDING',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
  CANCELLED = 'CANCELLED',
}
