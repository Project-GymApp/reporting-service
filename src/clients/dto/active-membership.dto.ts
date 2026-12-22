import { IsString } from 'class-validator';

export class ActiveMembershipDto {
  @IsString() clientId!: string;
  @IsString() membershipId!: string;
  @IsString() planName!: string;
  @IsString() endsAt!: string;
}
