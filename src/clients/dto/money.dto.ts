import { IsNumber, IsString } from 'class-validator';

/** A total in one currency. */
export class MoneyDto {
  @IsString() currency!: string;
  @IsNumber() total!: number;
}
