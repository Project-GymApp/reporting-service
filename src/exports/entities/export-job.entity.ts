import { Column, Entity, PrimaryColumn } from 'typeorm';

/** `export_jobs`: the untenanted queue - identifiers and times only, so the worker can find work across gyms. */
@Entity('export_jobs')
export class ExportJob {
  @PrimaryColumn('uuid') exportId!: string;
  @Column('uuid') tenantId!: string;
  @Column('timestamptz', { default: () => 'now()' }) requestedAt!: Date;
  @Column('timestamptz', { nullable: true }) startedAt!: Date | null;
  @Column('timestamptz', { nullable: true }) doneAt!: Date | null;
  @Column('timestamptz', { nullable: true }) sweptAt!: Date | null;
}
