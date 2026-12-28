import type { LedgerLine } from '../domain/ledger';
import { ledgerStageLabel } from '../domain/stages';
import type { ExportColumn } from '@/shared/export/types';
import { exportTableToExcel, exportTableToPdf } from '@/shared/export/table-export';
import { formatRwfExportNumber } from '@/shared/export/formatters';

const COLUMNS: ExportColumn<LedgerLine>[] = [
  { header: 'Contract', getValue: (row) => row.contractNumber || '—', pdfWidth: 28 },
  { header: 'Client', getValue: (row) => row.clientName || '—', pdfWidth: 32 },
  { header: 'Vet', getValue: (row) => row.vet?.name || '—', pdfWidth: 28 },
  { header: 'Stage', getValue: (row) => ledgerStageLabel(row.stage), pdfWidth: 24 },
  { header: 'Production date', getValue: (row) => row.prodDate || '—', pdfWidth: 24 },
  { header: 'Vet commission (RWF)', getValue: (row) => formatRwfExportNumber(row.vetCommission), pdfWidth: 28 },
  { header: 'Expected (RWF)', getValue: (row) => formatRwfExportNumber(row.expectedAmount), pdfWidth: 24 },
  { header: 'Received (RWF)', getValue: (row) => formatRwfExportNumber(row.receivedAmount), pdfWidth: 24 },
];

export interface LedgerExportParams {
  rows: LedgerLine[];
  from: string;
  to: string;
}

export async function exportLedgerToExcel(params: LedgerExportParams): Promise<void> {
  await exportTableToExcel({
    title: 'Finance ledger',
    subtitle: 'Livestock commission lines',
    filenameBase: 'finance_ledger',
    sheetName: 'Ledger',
    columns: COLUMNS,
    rows: params.rows,
    contextLines: [`Period: ${params.from} to ${params.to}`, 'Rejected lines are omitted'],
    summaryLines: [
      `Lines: ${params.rows.length}`,
      `Vet commission (RWF): ${formatRwfExportNumber(params.rows.reduce((sum, row) => sum + (row.vetCommission || 0), 0))}`,
    ],
  });
}

export async function exportLedgerToPdf(params: LedgerExportParams): Promise<void> {
  await exportTableToPdf({
    title: 'Finance ledger',
    subtitle: 'Livestock commission lines',
    filenameBase: 'finance_ledger',
    columns: COLUMNS,
    rows: params.rows,
    pdfOrientation: 'landscape',
    contextLines: [`Period: ${params.from} to ${params.to}`, 'Rejected lines are omitted'],
    summaryLines: [
      `Lines: ${params.rows.length}`,
      `Vet commission (RWF): ${formatRwfExportNumber(params.rows.reduce((sum, row) => sum + (row.vetCommission || 0), 0))}`,
    ],
  });
}
