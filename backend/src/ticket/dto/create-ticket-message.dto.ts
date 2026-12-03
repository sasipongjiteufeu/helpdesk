import { IsOptional, IsString, MaxLength } from 'class-validator';

/** Body of POST /tickets/:id/messages (sent as multipart together with attachments). */
export class CreateTicketMessageDto {
  // Message text, up to 5000 characters; optional because a message may contain only attachments.
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  message?: string;
}
