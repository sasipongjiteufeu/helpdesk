import { IsInt, IsOptional, IsString, MaxLength, Max, Min } from 'class-validator';

/** Body of POST /tickets/:id/rating. */
export class UpsertTicketRatingDto {
  // Star score, a whole number from 1 to 5.
  @IsInt()
  @Min(1)
  @Max(5)
  rating: number;

  // Optional feedback text, up to 1000 characters.
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  comment?: string;
}
