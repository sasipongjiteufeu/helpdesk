import { IsInt, IsOptional, Max, Min } from 'class-validator';

/** Paging options for listing a ticket's collaborators. */
export class ListTicketParticipantsDto {
  // 1-based page number.
  @IsOptional()
  @IsInt()
  @Min(1)
  page?: number;

  // Page size, 1-100.
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}
