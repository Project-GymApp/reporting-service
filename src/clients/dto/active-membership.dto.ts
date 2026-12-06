import { IsString } from 'class-validator';

/** A client's active membership. */
export class ActiveMembershipDto {
  @IsString() clientId!: string;
  @IsString() membershipId!: string;
  @IsString() planName!: string;
  @IsString() endsAt!: string;
}
