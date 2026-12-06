import { IsInt, IsString } from 'class-validator';

/** One plan's movements within the period. */
export class MovementDto {
  @IsString() planName!: string;
  @IsInt() enrollments!: number;
  @IsInt() renewals!: number;
  @IsInt() ended!: number;
  @IsInt() expired!: number;
}
