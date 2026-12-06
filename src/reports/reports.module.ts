import { Module } from '@nestjs/common';
import { ReportsController } from './reports.controller';

/** ReportsService itself comes from the core (SharedModule): the export worker uses the same one. */
@Module({ controllers: [ReportsController] })
export class ReportsModule {}
