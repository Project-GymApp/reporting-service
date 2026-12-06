import { Module } from '@nestjs/common';
import { ExportsController } from './exports.controller';
import { ExportsService } from './exports.service';

/** The staff's exports: request, list, status and download. The worker lives in the core. */
@Module({ controllers: [ExportsController], providers: [ExportsService] })
export class ExportsModule {}
