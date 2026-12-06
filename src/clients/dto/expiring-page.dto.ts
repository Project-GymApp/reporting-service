import { Type } from 'class-transformer';
import { IsArray, IsOptional, IsString, ValidateNested } from 'class-validator';
import { ExpiringDto } from './expiring.dto';

/** A page of memberships ending within the period. */
export class ExpiringPageDto {
  @IsArray() @ValidateNested({ each: true }) @Type(() => ExpiringDto) items!: ExpiringDto[];
  @IsOptional() @IsString() nextCursor!: string | null;
}
