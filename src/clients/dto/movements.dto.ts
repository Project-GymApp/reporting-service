import { Type } from 'class-transformer';
import { IsArray, ValidateNested } from 'class-validator';
import { MovementDto } from './movement.dto';

/** Movements per plan. */
export class MovementsDto {
  @IsArray() @ValidateNested({ each: true }) @Type(() => MovementDto) groups!: MovementDto[];
}
