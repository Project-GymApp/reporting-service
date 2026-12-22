import { IsString } from 'class-validator';

export class ExpiringDto {
  @IsString() membershipId!: string;
  @IsString() clientId!: string;
  @IsString() endsAt!: string;
}
