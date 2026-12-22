import { IsNumber, IsString } from 'class-validator';

export class MoneyDto {
  @IsString() currency!: string;
  @IsNumber() total!: number;
}
