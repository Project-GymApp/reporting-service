import { IsString } from 'class-validator';

/** One enrollment within the period. */
export class EnrollmentDto {
  @IsString() enrollmentId!: string;
  @IsString() clientId!: string;
  @IsString() branchId!: string;
  @IsString() enrolledAt!: string;
}
