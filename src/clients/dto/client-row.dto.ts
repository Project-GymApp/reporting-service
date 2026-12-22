import { IsIn, IsOptional, IsString } from 'class-validator';

export class ClientRowDto {
  @IsString() clientId!: string;
  @IsString() displayName!: string;
  @IsIn(['ACTIVE', 'INACTIVE']) status!: 'ACTIVE' | 'INACTIVE';
  @IsOptional() @IsString() mainBranchId!: string | null;
  @IsString() registrationDate!: string;
}
