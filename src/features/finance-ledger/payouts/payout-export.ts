import type { ExportColumn } from '@/shared/export/types';
import { exportTableToExcel, exportTableToPdf } from '@/shared/export/table-export';
import {
  formatExportDate,
  formatRwfExportNumber,
  sanitizeFilenameSegment,
} from '@/shared/export/formatters';
import type { Payout, PayoutVetRow } from '../domain';

const COLUMNS: ExportColumn<PayoutVetRow>[] = [
  {
    header: 'Payout number',
    getValue: () => '', // filled via closure in build — see buildColumns
    pdfWidth: 28,
  },
  {
    header: 'Vet name',
    getValue: (row) => row.name,
    pdfWidth: 32,
  },
  {
    header: 'Phone',
    getValue: (row) => row.phoneNumber?.trim() || '—',
    pdfWidth: 24,
  },
  {
    header: 'District',
    getValue: (row) => row.district?.trim() || '—',
    pdfWidth: 22,
  },
  {
    header: 'Bank',
    getValue: (row) => row.bankName?.trim() || '—',
    pdfWidth: 24,
  },
  {
    header: 'Account number',
    getValue: (row) => row.bankAccountNumber?.trim() || '—',
    pdfWidth: 28,
  },
  {
    header: 'Lines',
    getValue: (row) => row.lineCount,
    pdfWidth: 12,
  },
  {
    header: 'Amount to pay (RWF)',
    getValue: (row) => formatRwfExportNumber(row.amount),
    pdfWidth: 28,
  },
];

function buildColumns(payoutNumber: string): ExportColumn<PayoutVetRow>[] {
  return COLUMNS.map((col) =>
    col.header === 'Payout number'
      ? { ...col, getValue: () => payoutNumber }
      : col,
  );
}

export interface PayoutVetExportInput {
  payout: Payout;
  vets: PayoutVetRow[];
}

function buildReportMeta({ payout, vets }: PayoutVetExportInput) {
  const total = vets.reduce((sum, v) => sum + (v.amount || 0), 0);
  return {
    title: `Vet payment list — ${payout.payoutNumber}`,
    subtitle: 'One row per vet. Use this sheet to pay prepared payouts.',
    contextLines: [
      `Payout: ${payout.payoutNumber}`,
      `Status: ${payout.status}`,
      `Prepared: ${formatExportDate(payout.preparedAt)}`,
      `Prepared by: ${payout.preparedBy.name}`,
      ...(payout.notes ? [`Notes: ${payout.notes}`] : []),
    ],
    summaryLines: [
      `Vets: ${vets.length}`,
      `Lines (on payout): ${payout.lineCount}`,
      `Total to pay: ${total.toLocaleString('en-US')} RWF`,
    ],
    filenameBase: `payout_${sanitizeFilenameSegment(payout.payoutNumber)}_vet_payments`,
    sheetName: 'Vet payments',
    columns: buildColumns(payout.payoutNumber),
    rows: vets,
    pdfOrientation: 'landscape' as const,
  };
}

/** Excel: one row per vet for a PREPARED payout. */
export async function exportPayoutVetsToExcel(input: PayoutVetExportInput): Promise<void> {
  if (input.payout.status !== 'PREPARED') {
    throw new Error('Only prepared payouts can be exported for payment.');
  }
  if (!input.vets.length) throw new Error('No vets to export for this payout.');
  await exportTableToExcel(buildReportMeta(input));
}

/** PDF: one row per vet for a PREPARED payout. */
export async function exportPayoutVetsToPdf(input: PayoutVetExportInput): Promise<void> {
  if (input.payout.status !== 'PREPARED') {
    throw new Error('Only prepared payouts can be exported for payment.');
  }
  if (!input.vets.length) throw new Error('No vets to export for this payout.');
  await exportTableToPdf(buildReportMeta(input));
}
