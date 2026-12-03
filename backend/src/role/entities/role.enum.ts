/** The three roles in the system. */
export enum RoleEnum {
  USER = 'USER',   // regular requester: creates and follows own tickets
  AGENT = 'AGENT', // computer-center staff: handles tickets
  ADMIN = 'ADMIN', // administrator: manages roles and sees all stats
}