import { Column, Entity, PrimaryColumn } from 'typeorm';
import type { ReportKind } from '../../common/interfaces/report-kind.interface';
import type { ExportParameters } from '../interfaces/export-parameters.interface';

/** `exports`: a file exists exactly while the export is READY, and at most one per gym is RUNNING. */
@Entity('exports')
export class Export {
  @PrimaryColumn('uuid') id!: string;
  @Column('uuid') tenantId!: string;
  @Column('uuid') requestedByStaffId!: string;
  @Column('varchar', { length: 12 }) report!: ReportKind;
  @Column('varchar', { length: 4 }) format!: 'XLSX' | 'PDF';
  @Column('jsonb') parameters!: ExportParameters;
  @Column('varchar', { length: 8, default: 'PENDING' }) state!: 'PENDING' | 'RUNNING' | 'READY' | 'FAILED' | 'EXPIRED';
  @Column('varchar', { length: 30, nullable: true }) failure!: string | null;
  @Column('bytea', { nullable: true, select: false }) file!: Buffer | null;
  @Column('varchar', { length: 120, nullable: true }) fileName!: string | null;
  @Column('int', { nullable: true }) rowCount!: number | null;
  @Column('timestamptz', { default: () => 'now()' }) requestedAt!: Date;
  @Column('timestamptz', { nullable: true }) startedAt!: Date | null;
  @Column('timestamptz', { nullable: true }) completedAt!: Date | null;
}
