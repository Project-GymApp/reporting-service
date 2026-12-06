import { IsIn, IsOptional, IsString } from 'class-validator';

/** One entry of the gym's recent activity. */
export class ActivityDto {
  @IsString() id!: string;
  @IsString() action!: string;
  @IsIn(['STAFF', 'SYSTEM']) actorType!: 'STAFF' | 'SYSTEM';
  @IsOptional() @IsString() staffId!: string | null;
  @IsString() description!: string;
  @IsString() occurredAt!: string;
}
