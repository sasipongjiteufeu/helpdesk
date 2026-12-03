import {
  IsArray,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  MaxLength,
} from 'class-validator';
import { TicketStatus } from '../entities/ticket-state.enum';
/**
 * Body of POST /tickets (multipart form; pictures are sent separately as files).
 * UpdateTicketDto reuses these fields as optional.
 */
export class CreateTicketDto {
  
  // Short summary of the problem, up to 200 characters.
  @IsString() 
  @MaxLength(200) 
  title: string;
 
  // Description of the problem, up to 1000 characters.
  @IsString()
  @MaxLength(1000) 
  detail: string;

  // Contact phone number, up to 20 characters (optional).
  @IsOptional() 
  @IsString() 
  @MaxLength(20)
  telephone?: string;

    // --- Assign Ticket fields ---
  @IsOptional()
  @IsUUID()
  userId?: string; // the user (agent) assigned to handle the ticket

  // --- Change Status fields ---
  @IsOptional()
  @IsEnum(TicketStatus)
  status?: TicketStatus; // "OPEN" | "IN_PROGRESS" | "RESOLVED"
}


