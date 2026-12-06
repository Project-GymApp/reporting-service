import { IsString } from 'class-validator';

/** A staff member's name in People's summaries. */
export class StaffSummaryDto {
  @IsString() staffId!: string;
  @IsString() displayName!: string;
}
