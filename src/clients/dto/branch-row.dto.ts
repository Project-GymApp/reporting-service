import { IsOptional, IsString } from 'class-validator';

export class BranchRowDto {
  @IsString() branchId!: string;
  @IsString() name!: string;
  @IsString() status!: string;
  @IsOptional() @IsString() city!: string | null;
}
