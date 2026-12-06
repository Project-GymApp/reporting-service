import { Type } from 'class-transformer';
import { IsArray, IsOptional, IsString, ValidateNested } from 'class-validator';
import { PaymentRowDto } from './payment-row.dto';

/** A page of payments. */
export class PaymentPageDto {
  @IsArray() @ValidateNested({ each: true }) @Type(() => PaymentRowDto) items!: PaymentRowDto[];
  @IsOptional() @IsString() nextCursor!: string | null;
}
