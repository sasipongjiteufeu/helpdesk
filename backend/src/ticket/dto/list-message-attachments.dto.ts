import { IsInt, IsOptional, Max, Min } from 'class-validator';

/** Paging options for listing a message's attachments. */
export class ListMessageAttachmentsDto {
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
