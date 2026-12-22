import { IsString } from 'class-validator';

export class StaffSummaryDto {
  @IsString() staffId!: string;
  @IsString() displayName!: string;
}
