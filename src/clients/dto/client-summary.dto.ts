import { IsString } from 'class-validator';

/** A client's name in People's summaries. */
export class ClientSummaryDto {
  @IsString() clientId!: string;
  @IsString() displayName!: string;
}
