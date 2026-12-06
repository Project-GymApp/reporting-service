import { IsString } from 'class-validator';

/** The part of Organization's configuration this service reads. */
export class ConfigurationDto {
  @IsString() currency!: string;
  @IsString() timezone!: string;
}
