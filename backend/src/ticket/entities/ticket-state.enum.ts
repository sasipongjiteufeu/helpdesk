/** Lifecycle of a ticket. */
export enum TicketStatus {
  OPEN = 'OPEN',               // newly created, waiting for an agent
  IN_PROGRESS = 'IN_PROGRESS', // an agent is working on it
  RESOLVED = 'RESOLVED',       // finished/closed
}