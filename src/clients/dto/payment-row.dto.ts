import { IsInt, IsNumber, IsOptional, IsString } from 'class-validator';

export class PaymentRowDto {
  @IsString() paymentId!: string;
  @IsString() clientId!: string;
  @IsNumber() amount!: number;
  @IsString() currency!: string;
  @IsString() paidAt!: string;
  @IsString() paymentMethodName!: string;
  @IsOptional() @IsString() branchId!: string | null;
  @IsOptional() @IsString() receivedByStaffId!: string | null;
  @IsInt() receiptNumber!: number;
}
