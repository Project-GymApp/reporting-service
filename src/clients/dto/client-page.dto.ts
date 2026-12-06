import { Type } from 'class-transformer';
import { IsArray, IsOptional, IsString, ValidateNested } from 'class-validator';
import { ClientRowDto } from './client-row.dto';

/** A page of People's clients. */
export class ClientPageDto {
  @IsArray() @ValidateNested({ each: true }) @Type(() => ClientRowDto) items!: ClientRowDto[];
  @IsOptional() @IsString() nextCursor!: string | null;
}
