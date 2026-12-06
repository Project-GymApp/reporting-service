import { IsInt, IsNumber, IsOptional, IsString } from 'class-validator';

/** One payment, with its branch of sale and the staff member who took it. */
export class PaymentRowDto {
  @IsString() paymentId!: string;
  @IsString() clientId!: string;
  @IsNumber() amount!: number;
  @IsString() currency!: string;
  @IsString() paidAt!: string;
  @IsString() paymentMethodName!: string;
  @IsOptional() @IsString() branchId!: string | null;
  @IsString() receivedByStaffId!: string;
  @IsInt() receiptNumber!: number;
}
