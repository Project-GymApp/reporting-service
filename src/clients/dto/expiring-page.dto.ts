import { Type } from 'class-transformer';
import { IsArray, IsOptional, IsString, ValidateNested } from 'class-validator';
import { ExpiringDto } from './expiring.dto';

export class ExpiringPageDto {
  @IsArray() @ValidateNested({ each: true }) @Type(() => ExpiringDto) items!: ExpiringDto[];
  @IsOptional() @IsString() nextCursor!: string | null;
}
