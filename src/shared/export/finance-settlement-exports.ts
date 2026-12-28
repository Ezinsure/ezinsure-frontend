import type { ExportColumn } from '@/shared/export/types';
import { exportTableToExcel, exportTableToPdf } from '@/shared/export/table-export';
import { formatRwfExportNumber } from '@/shared/export/formatters';

export interface FinanceSettlementExportRow {
  name: string;
  email?: string;
  phoneNumber?: string;
  bankName?: string;
  bankAccountNumber?: string;
  district?: string;
  applicationsCount: number;
  totalCommission: number;
  netPremium?: number;
}

const COLUMNS: ExportColumn<FinanceSettlementExportRow>[] = [
  { header: 'Name', getValue: (row) => row.name, pdfWidth: 32 },
  { header: 'Email', getValue: (row) => row.email || '—', pdfWidth: 34 },
  { header: 'Phone', getValue: (row) => row.phoneNumber || '—', pdfWidth: 24 },
  { header: 'District', getValue: (row) => row.district || '—', pdfWidth: 22 },
  { header: 'Bank', getValue: (row) => row.bankName || '—', pdfWidth: 24 },
  { header: 'Account', getValue: (row) => row.bankAccountNumber || '—', pdfWidth: 24 },
  { header: 'Applications', getValue: (row) => row.applicationsCount, pdfWidth: 18 },
  { header: 'Net premium (RWF)', getValue: (row) => formatRwfExportNumber(row.netPremium), pdfWidth: 24 },
  { header: 'Commission (RWF)', getValue: (row) => formatRwfExportNumber(row.totalCommission), pdfWidth: 26 },
];

export interface FinanceSettlementExportParams {
  rows: FinanceSettlementExportRow[];
  title: string;
  filenameBase: string;
  startDate: string;
  endDate: string;
  statusLabel: string;
}

function context(params: FinanceSettlementExportParams): string[] {
  return [
    `Period: ${params.startDate} to ${params.endDate}`,
    `Status: ${params.statusLabel}`,
    'Rejected applications are omitted',
  ];
}

function summary(rows: FinanceSettlementExportRow[]): string[] {
  const commission = rows.reduce((sum, row) => sum + (row.totalCommission || 0), 0);
  const applications = rows.reduce((sum, row) => sum + (row.applicationsCount || 0), 0);
  return [
    `Rows: ${rows.length}`,
    `Applications: ${applications}`,
    `Commission (RWF): ${formatRwfExportNumber(commission)}`,
  ];
}

export async function exportFinanceSettlementToExcel(params: FinanceSettlementExportParams): Promise<void> {
  await exportTableToExcel({
    title: params.title,
    filenameBase: params.filenameBase,
    sheetName: 'Finance',
    columns: COLUMNS,
    rows: params.rows,
    contextLines: context(params),
    summaryLines: summary(params.rows),
  });
}

export async function exportFinanceSettlementToPdf(params: FinanceSettlementExportParams): Promise<void> {
  await exportTableToPdf({
    title: params.title,
    filenameBase: params.filenameBase,
    columns: COLUMNS,
    rows: params.rows,
    pdfOrientation: 'landscape',
    contextLines: context(params),
    summaryLines: summary(params.rows),
  });
}
