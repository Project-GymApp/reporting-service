import { Type } from 'class-transformer';
import { IsArray, ValidateNested } from 'class-validator';
import { ActiveMembershipDto } from './active-membership.dto';

/** The active memberships of the clients asked about. */
export class ActiveMembershipsDto {
  @IsArray() @ValidateNested({ each: true }) @Type(() => ActiveMembershipDto) items!: ActiveMembershipDto[];
}
