import { Injectable } from '@nestjs/common';
import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import type { Report } from '../reports/interfaces/report.interface';
import type { ReportKind } from '../common/interfaces/report-kind.interface';
import type { Money } from '../clients/interfaces/billing.interface';

interface Column {
  readonly header: string;
  readonly width: number;
  readonly value: (row: Record<string, unknown>) => string | number | null;
  readonly money?: boolean;
}

const text = (v: unknown) => (v === null || v === undefined ? null : String(v));
const date = (v: unknown) => (typeof v === 'string' ? v.slice(0, 10) : null);
const moneyText = (xs: unknown) => ((xs as Money[] | null) ?? []).map((m) => `${m.currency} ${m.total.toFixed(2)}`).join(' · ');

const COLUMNS: Record<ReportKind, Column[]> = {
  PAYMENTS: [
    { header: 'Fecha', width: 12, value: (r) => date(r.paidAt) },
    { header: 'Recibo', width: 8, value: (r) => r.receiptNumber as number },
    { header: 'Cliente', width: 26, value: (r) => text(r.clientName ?? r.clientId) },
    { header: 'Valor', width: 14, value: (r) => r.amount as number, money: true },
    { header: 'Moneda', width: 8, value: (r) => text(r.currency) },
    { header: 'Método', width: 14, value: (r) => text(r.paymentMethodName) },
    { header: 'Sede', width: 18, value: (r) => text(r.branchName ?? r.branchId) },
    { header: 'Recibió', width: 22, value: (r) => text(r.staffName ?? r.receivedByStaffId) },
  ],
  MEMBERSHIPS: [
    { header: 'Plan', width: 26, value: (r) => text(r.planName) },
    { header: 'Inscripciones', width: 14, value: (r) => r.enrollments as number },
    { header: 'Renovaciones', width: 14, value: (r) => r.renewals as number },
    { header: 'Finalizadas', width: 12, value: (r) => r.ended as number },
    { header: 'Vencidas', width: 10, value: (r) => r.expired as number },
  ],
  // Clarification Q2: exactly these - no document, contact, birth date or custom field.
  CLIENTS: [
    { header: 'Nombre', width: 28, value: (r) => text(r.name) },
    { header: 'Estado', width: 10, value: (r) => (r.status === 'ACTIVE' ? 'Activo' : 'Inactivo') },
    { header: 'Sede principal', width: 18, value: (r) => text(r.mainBranchName) },
    { header: 'Registro', width: 12, value: (r) => date(r.registrationDate) },
    { header: 'Plan activo', width: 20, value: (r) => text((r.activeMembership as { planName?: string } | null)?.planName) },
    { header: 'Vence', width: 12, value: (r) => date((r.activeMembership as { endsAt?: string } | null)?.endsAt) },
  ],
  BRANCHES: [
    { header: 'Sede', width: 24, value: (r) => text(r.name) ?? 'Sin sede' },
    { header: 'Estado', width: 10, value: (r) => text(r.status) },
    { header: 'Clientes activos', width: 16, value: (r) => r.activeClients as number | null },
    { header: 'Inscripciones nuevas', width: 18, value: (r) => r.newEnrollments as number | null },
    { header: 'Ingresos', width: 28, value: (r) => moneyText(r.revenue) },
  ],
};

const TITLES: Record<ReportKind, string> = {
  PAYMENTS: 'Pagos',
  MEMBERSHIPS: 'Membresías',
  CLIENTS: 'Clientes',
  BRANCHES: 'Sedes',
};

const FILE_SLUGS: Record<ReportKind, string> = { PAYMENTS: 'pagos', MEMBERSHIPS: 'membresias', CLIENTS: 'clientes', BRANCHES: 'sedes' };

/** Totals rows: one per currency, under the money column (payments only). */
function totals(kind: ReportKind, report: Report): Money[] {
  return kind === 'PAYMENTS' ? (((report.totals as { all?: Money[] } | undefined)?.all) ?? []) : [];
}

/**
 * A report as a file (research R-509): the same row set the screen shows
 * (FR-010), one column spec per report, rendered as `.xlsx` or PDF. Money stays
 * a number with two decimals; totals are per currency, never added together.
 */
@Injectable()
export class ExportRenderer {
  /** The download's name: the report's slug, the period's first day, the format. */
  fileName(kind: ReportKind, day: string, format: 'XLSX' | 'PDF'): string {
    return `${FILE_SLUGS[kind]}-${day}.${format.toLowerCase()}`;
  }

  async xlsx(kind: ReportKind, report: Report): Promise<Buffer> {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet(TITLES[kind]);
    const cols = COLUMNS[kind];
    ws.columns = cols.map((c) => ({ header: c.header, width: c.width, style: c.money ? { numFmt: '#,##0.00' } : {} }));
    ws.getRow(1).font = { bold: true };
    for (const row of report.rows) ws.addRow(cols.map((c) => c.value(row)));
    const moneyAt = cols.findIndex((c) => c.money);
    for (const t of totals(kind, report)) {
      const r = ws.addRow([]);
      r.getCell(1).value = 'Total';
      r.getCell(moneyAt + 1).value = t.total;
      r.getCell(moneyAt + 2).value = t.currency;
      r.font = { bold: true };
    }
    return Buffer.from(await wb.xlsx.writeBuffer());
  }

  pdf(kind: ReportKind, report: Report, filters: string, generatedAt: Date): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 36, info: { Title: TITLES[kind] } });
      const chunks: Buffer[] = [];
      doc.on('data', (c: Buffer) => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      const cols = COLUMNS[kind];
      const usable = doc.page.width - 72;
      const scale = usable / cols.reduce((n, c) => n + c.width, 0);
      const widths = cols.map((c) => c.width * scale);
      const bottom = doc.page.height - 48;

      doc.font('Helvetica-Bold').fontSize(14).text(`Reporte de ${TITLES[kind].toLowerCase()}`);
      doc.font('Helvetica').fontSize(9).fillColor('#555').text(`${filters} · Generado ${generatedAt.toISOString().slice(0, 16).replace('T', ' ')} UTC`);
      doc.fillColor('#000').moveDown();

      const line = (values: Array<string | number | null>, bold = false) => {
        if (doc.y > bottom) doc.addPage();
        const y = doc.y;
        let x = 36;
        doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(8);
        values.forEach((v, i) => {
          const cell = typeof v === 'number' && cols[i]?.money ? v.toFixed(2) : v === null ? '' : String(v);
          doc.text(cell, x, y, { width: widths[i] - 4, lineBreak: false, ellipsis: true });
          x += widths[i];
        });
        doc.x = 36;
        doc.y = y + 12;
      };

      line(cols.map((c) => c.header), true);
      for (const row of report.rows) line(cols.map((c) => c.value(row)));
      const moneyAt = cols.findIndex((c) => c.money);
      for (const t of totals(kind, report)) line(cols.map((_, i) => (i === 0 ? 'Total' : i === moneyAt ? t.total : i === moneyAt + 1 ? t.currency : null)), true);
      doc.end();
    });
  }
}
