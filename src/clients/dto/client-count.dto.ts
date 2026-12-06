import { IsInt, IsOptional, IsString } from 'class-validator';

/** People's client counts for one main branch, or all. */
export class ClientCountDto {
  @IsOptional() @IsString() mainBranchId!: string | null;
  @IsInt() active!: number;
  @IsInt() inactive!: number;
}
