import { IsString, MaxLength } from 'class-validator';
/** Body of POST /tickets/:id/tags. */
export class CreateTicketTagDto {
  // Tag text, up to 50 characters (a leading "#" is removed by the service).
  @IsString() @MaxLength(50)
  name?: string;
}
