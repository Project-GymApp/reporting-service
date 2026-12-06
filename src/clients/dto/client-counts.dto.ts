import { Type } from 'class-transformer';
import { IsArray, ValidateNested } from 'class-validator';
import { ClientCountDto } from './client-count.dto';

/** People's client counts. */
export class ClientCountsDto {
  @IsArray() @ValidateNested({ each: true }) @Type(() => ClientCountDto) groups!: ClientCountDto[];
}
