import { PartialType } from '@nestjs/mapped-types';
import { CreateTicketDto } from './create-ticket.dto';
import { IsEnum, IsOptional, IsUUID } from 'class-validator';
import { TicketStatus } from '../entities/ticket-state.enum';

/**
 * Body of PATCH /tickets/:id: every field of CreateTicketDto, all optional.
 * Note: `state`, `assignedToId` and `tal` are accepted but the service does not use them
 * (status and assignment have their own endpoints).
 */
export class UpdateTicketDto extends PartialType(CreateTicketDto) {
// Unused; status changes go through PATCH /tickets/:id/status.
@IsOptional()
  @IsEnum(TicketStatus)
  state?: TicketStatus;

  // Unused; assignment goes through PATCH /tickets/:id/assign.
  @IsOptional()
  @IsUUID()
  assignedToId?: string;
  // Leftover typo-field ("tal"); always undefined.
  tal: undefined;
}
