import { IsNumber, IsOptional, IsString } from 'class-validator';

/** Revenue for one method or branch, in one currency. */
export class RevenueGroupDto {
  @IsOptional() @IsString() key!: string | null;
  @IsString() currency!: string;
  @IsNumber() total!: number;
}
