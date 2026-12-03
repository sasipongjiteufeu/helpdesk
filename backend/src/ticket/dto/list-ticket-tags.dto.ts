import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';
/** Paging options (page, limit). Also used as the body of the public/mine list endpoints. */
export class ListTicketTagsDto {
  // 1-based page number.
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100000)
  page?: number;
  // Page size, 1-100.
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100)
  limit?: number;
}
