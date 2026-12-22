import { IsString } from 'class-validator';

export class EnrollmentDto {
  @IsString() enrollmentId!: string;
  @IsString() clientId!: string;
  @IsString() branchId!: string;
  @IsString() enrolledAt!: string;
}
