import { IsString } from 'class-validator';

/** A membership ending within the period. */
export class ExpiringDto {
  @IsString() membershipId!: string;
  @IsString() clientId!: string;
  @IsString() endsAt!: string;
}
