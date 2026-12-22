import { Type } from 'class-transformer';
import { IsArray, ValidateNested } from 'class-validator';
import { MoneyDto } from './money.dto';
import { RevenueGroupDto } from './revenue-group.dto';

export class RevenueDto {
  @IsArray() @ValidateNested({ each: true }) @Type(() => MoneyDto) totals!: MoneyDto[];
  @IsArray() @ValidateNested({ each: true }) @Type(() => RevenueGroupDto) groups!: RevenueGroupDto[];
}
