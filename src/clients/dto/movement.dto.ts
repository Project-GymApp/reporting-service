import { IsInt, IsString } from 'class-validator';

export class MovementDto {
  @IsString() planName!: string;
  @IsInt() enrollments!: number;
  @IsInt() renewals!: number;
  @IsInt() ended!: number;
  @IsInt() expired!: number;
}
