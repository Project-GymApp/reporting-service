import { IsInt, IsOptional, IsString } from 'class-validator';

export class ClientCountDto {
  @IsOptional() @IsString() mainBranchId!: string | null;
  @IsInt() active!: number;
  @IsInt() inactive!: number;
}
