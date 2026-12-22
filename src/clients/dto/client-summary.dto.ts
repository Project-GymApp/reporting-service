import { IsString } from 'class-validator';

export class ClientSummaryDto {
  @IsString() clientId!: string;
  @IsString() displayName!: string;
}
