import { IsString } from 'class-validator';

export class ConfigurationDto {
  @IsString() currency!: string;
  @IsString() timezone!: string;
}
