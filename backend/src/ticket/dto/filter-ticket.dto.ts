import { TicketStatus } from '../entities/ticket.entity';
import { ArrayMaxSize, IsArray, IsEnum, IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { Type } from 'class-transformer';
// Allowed filter names (used by the validators below).
const FILTERS = ['ALL', 'ACTIVE', 'OPEN', 'IN_PROGRESS', 'RESOLVED', 'FINISHED_BY_ME', 'COMMIT', 'IN_PROGRESS_BY_ME'];

/**
 * A ticket-list filter tab:
 *  ALL (no filter), ACTIVE (OPEN + IN_PROGRESS), OPEN, IN_PROGRESS, RESOLVED,
 *  FINISHED_BY_ME (resolved by the caller), COMMIT / IN_PROGRESS_BY_ME (in progress and handled by the caller).
 */
export type TicketFilterName =
  | 'ALL'
  | 'ACTIVE'
  | 'OPEN'
  | 'IN_PROGRESS'
  | 'RESOLVED'
  | 'FINISHED_BY_ME'
  | 'COMMIT'
  | 'IN_PROGRESS_BY_ME';

/** Body of POST /tickets/filter. */
export class FilterTicketDto {
  // A single filter (older clients); `filters` is preferred.
  @IsOptional() @IsIn(FILTERS)
  filter?: TicketFilterName;
  // Several filters at once (max 8); results match ANY of them.
  @IsOptional() @IsArray() @ArrayMaxSize(8) @IsIn(FILTERS, { each: true })
  filters?: TicketFilterName[];
  // Free-text search (max 200 characters); "#tag" searches tags for staff.
  @IsOptional() @IsString() @MaxLength(200)
  search?: string;
  // 1-based page number.
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100000)
  page?: number;
  // Page size, 1-100.
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100)
  limit?: number;
  // Exact status (accepted by validation; the service currently uses `filters`).
  @IsOptional() @IsEnum(TicketStatus)
  status?: TicketStatus;
}
