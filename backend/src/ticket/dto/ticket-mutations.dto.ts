import { IsEnum, IsUUID } from 'class-validator';
import { TicketStatus } from '../entities/ticket-state.enum';
/** Body of PATCH /tickets/:id/assign: `userId` is the id of the agent to assign. */
export class AssignTicketDto { @IsUUID() userId: string; }
/** Body of PATCH /tickets/:id/status: `status` is the new status (OPEN, IN_PROGRESS or RESOLVED). */
export class ChangeTicketStatusDto { @IsEnum(TicketStatus) status: TicketStatus; }
