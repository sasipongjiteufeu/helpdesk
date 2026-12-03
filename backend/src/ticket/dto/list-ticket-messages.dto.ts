import { IsIn, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';

/** Options for listing a ticket's chat messages. */
export class ListTicketMessagesDto {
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

  // Text that messages must contain.
  @IsOptional()
  @IsString()
  search?: string;

  // Order by time: ASC = oldest first (default), DESC = newest first.
  @IsOptional()
  @IsIn(['ASC', 'DESC'])
  sort?: 'ASC' | 'DESC';
}
