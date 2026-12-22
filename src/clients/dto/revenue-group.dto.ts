import { IsNumber, IsOptional, IsString } from 'class-validator';

export class RevenueGroupDto {
  @IsOptional() @IsString() key!: string | null;
  @IsString() currency!: string;
  @IsNumber() total!: number;
}
