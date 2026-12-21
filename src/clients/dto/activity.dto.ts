import { IsIn, IsOptional, IsString } from 'class-validator';
import type { Activity } from '../interfaces/audit.interface';

/** One entry of the gym's recent activity. */
export class ActivityDto {
  @IsString() id!: string;
  @IsString() action!: string;
  @IsIn(['STAFF', 'SYSTEM', 'CLIENT', 'VIRTUE']) actorType!: Activity['actorType'];
  @IsOptional() @IsString() staffId!: string | null;
  @IsString() description!: string;
  @IsString() occurredAt!: string;
}
