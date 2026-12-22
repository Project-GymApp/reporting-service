import { Type } from 'class-transformer';
import { IsArray, IsInt, IsOptional, IsString, ValidateNested } from 'class-validator';
import { EnrollmentDto } from './enrollment.dto';

export class EnrollmentsDto {
  @IsInt() count!: number;
  @IsArray() @ValidateNested({ each: true }) @Type(() => EnrollmentDto) items!: EnrollmentDto[];
  @IsOptional() @IsString() nextCursor!: string | null;
}
