import { IsOptional, IsUUID } from 'class-validator';

/** Body of POST /tickets/:id/leave. */
export class LeaveTicketDto {
  // Optional agent id; if given it must equal the caller's own id (you can only remove yourself).
  @IsOptional()
  @IsUUID()
  agentId?: string;
}
