import { IsArray, IsOptional, IsUUID, ValidateIf } from 'class-validator';

/** Body of POST /tickets/:id/agents. Send EITHER one `agentId` OR a list `agentIds`. */
export class AddTicketAgentsDto {
  // Id of a single agent to add (required when `agentIds` is not given).
  @ValidateIf((dto: AddTicketAgentsDto) => !dto.agentIds?.length)
  @IsUUID()
  agentId?: string;

  // Ids of several agents to add at once (required when `agentId` is not given).
  @ValidateIf((dto: AddTicketAgentsDto) => !dto.agentId)
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  agentIds?: string[];
}
