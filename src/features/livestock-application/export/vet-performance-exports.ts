import type { VetPerformanceRow } from '@/features/livestock-application/hooks/use-vet-analytics';
import type { ExportColumn } from '@/shared/export/types';
import { exportTableToExcel, exportTableToPdf } from '@/shared/export/table-export';
import { formatRwfExportNumber } from '@/shared/export/formatters';

const COLUMNS: ExportColumn<VetPerformanceRow>[] = [
  { header: 'Veterinarian', getValue: (row) => row.vetName, pdfWidth: 32 },
  { header: 'Email', getValue: (row) => row.email || '—', pdfWidth: 36 },
  { header: 'Phone', getValue: (row) => row.phoneNumber || '—', pdfWidth: 24 },
  { header: 'Province', getValue: (row) => row.province || '—', pdfWidth: 24 },
  { header: 'District', getValue: (row) => row.district || '—', pdfWidth: 24 },
  { header: 'Applications', getValue: (row) => row.totalApplications, pdfWidth: 20 },
  {
    header: 'Insured value (RWF)',
    getValue: (row) => formatRwfExportNumber(row.totalInsuranceAmount),
    pdfWidth: 28,
  },
  {
    header: 'Total commission (RWF)',
    getValue: (row) => formatRwfExportNumber(row.totalCommission),
    pdfWidth: 30,
  },
  {
    header: 'Average commission (RWF)',
    getValue: (row) => Math.round(row.averageCommission),
    pdfWidth: 28,
  },
];

export interface VetPerformanceExportParams {
  rows: VetPerformanceRow[];
  startDate: string;
  endDate: string;
  searchQuery?: string;
}

function contextLines(params: VetPerformanceExportParams): string[] {
  const lines = [`Period: ${params.startDate} to ${params.endDate}`];
  if (params.searchQuery?.trim()) lines.push(`Search: ${params.searchQuery.trim()}`);
  return lines;
}

function summaryLines(rows: VetPerformanceRow[]): string[] {
  const applications = rows.reduce((sum, row) => sum + row.totalApplications, 0);
  const commission = rows.reduce((sum, row) => sum + row.totalCommission, 0);
  return [
    `Veterinarians: ${rows.length}`,
    `Applications: ${applications}`,
    `Total commission (RWF): ${formatRwfExportNumber(commission)}`,
  ];
}

export async function exportVetPerformanceToExcel(params: VetPerformanceExportParams): Promise<void> {
  await exportTableToExcel({
    title: 'Vet performance',
    subtitle: 'Livestock veterinarian performance',
    filenameBase: 'vet_performance',
    sheetName: 'Vet performance',
    columns: COLUMNS,
    rows: params.rows,
    contextLines: contextLines(params),
    summaryLines: summaryLines(params.rows),
  });
}

export async function exportVetPerformanceToPdf(params: VetPerformanceExportParams): Promise<void> {
  await exportTableToPdf({
    title: 'Vet performance',
    subtitle: 'Livestock veterinarian performance',
    filenameBase: 'vet_performance',
    columns: COLUMNS,
    rows: params.rows,
    pdfOrientation: 'landscape',
    contextLines: contextLines(params),
    summaryLines: summaryLines(params.rows),
  });
}
