'use client';

import { Suspense, useMemo, useState } from 'react';
import { DataExportActions } from '@/components/ui/data-export-actions';
import { useToast } from '@/components/ui/toast';
import { DEFAULT_PAGE_SIZE } from '../domain';
import type { LedgerSource, LedgerStage } from '../domain';
import { useFinanceLedgerApi } from '../api/use-finance-ledger-api';
import { useUrlState } from '../hooks/use-url-state';
import { resolvePeriodPreset } from '../period/presets';
import { PageHeader } from '../ui/page-header';
import { Pagination } from '../ui/pagination';
import { exportLedgerToExcel, exportLedgerToPdf } from './ledger-export';
import { LedgerFilters } from './ledger-filters';
import { LedgerTable } from './ledger-table';
import { LineDetailDrawer } from './line-detail-drawer';
import { useLedgerLines } from './use-ledger-lines';

const defaults = (() => {
  const span = resolvePeriodPreset('sixMonths');
  return {
    page: 1,
    pageSize: DEFAULT_PAGE_SIZE,
    sort: '-submittedAt',
    search: '',
    from: span.from,
    to: span.to,
    stage: [] as string[],
    source: '',
    mismatch: '',
    /** Open line id — keeps the drawer shareable and refresh-safe. */
    line: '',
  };
})();

function LedgerBody() {
  const { values, setValues, reset } = useUrlState(defaults);
  const api = useFinanceLedgerApi();
  const { showToast, ToastContainer } = useToast();
  const [exporting, setExporting] = useState(false);
  const query = useMemo(
    () => ({
      page: values.page,
      pageSize: values.pageSize,
      sort: values.sort,
      search: values.search,
      from: values.from,
      to: values.to,
      stage: values.stage,
      source: values.source,
      mismatch: values.mismatch,
    }),
    [values],
  );
  const { data, loading, fetching, error, reload } = useLedgerLines(query);

  async function exportLines(kind: 'excel' | 'pdf') {
    setExporting(true);
    try {
      const exported = await api.listLines({
        module: 'livestock',
        exportAll: true,
        sort: values.sort,
        search: values.search || undefined,
        stage: values.stage.length ? (values.stage as LedgerStage[]) : undefined,
        source: (values.source || undefined) as LedgerSource | undefined,
        hasOpenMismatch: values.mismatch === 'open' ? true : undefined,
        period: { from: values.from, to: values.to, by: 'submittedAt' },
      });
      const rows = exported.data ?? [];
      if (!rows.length) {
        showToast('No ledger lines to export for the current filters.', 'info');
        return;
      }
      const input = { rows, from: values.from, to: values.to };
      if (kind === 'excel') await exportLedgerToExcel(input);
      else await exportLedgerToPdf(input);
      showToast(kind === 'excel' ? 'Ledger exported to Excel.' : 'Ledger exported to PDF.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Export failed.', 'error');
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-5 p-4 sm:p-6">
      <ToastContainer />
      <PageHeader
        title="Ledger"
        description="Every commission line from submission to reimbursement. Rejected lines are hidden and left out of exports. Click a row to see its full timeline."
        actions={
          <DataExportActions
            onExportExcel={() => exportLines('excel')}
            onExportPdf={() => exportLines('pdf')}
            disabled={loading || exporting}
          />
        }
      />

      <LedgerFilters
        values={{
          from: values.from,
          to: values.to,
          search: values.search,
          stage: values.stage,
          source: values.source,
          mismatch: values.mismatch,
        }}
        onChange={(patch) => setValues(patch)}
        onReset={() =>
          setValues({
            search: '',
            stage: [],
            source: '',
            mismatch: '',
            from: defaults.from,
            to: defaults.to,
          })
        }
      />

      <LedgerTable
        rows={data?.data}
        loading={loading}
        fetching={fetching}
        error={error}
        onRetry={reload}
        sort={values.sort}
        onSortChange={(sort) => setValues({ sort })}
        activeLineId={values.line || undefined}
        onRowClick={(line) => setValues({ line: line.id })}
      />

      <Pagination
        meta={data?.meta}
        disabled={fetching}
        onPageChange={(page) => setValues({ page })}
        onPageSizeChange={(pageSize) => setValues({ pageSize })}
      />

      <LineDetailDrawer
        lineId={values.line || undefined}
        onClose={() => setValues({ line: '' })}
      />
    </div>
  );
}

/** Unified livestock ledger. Filters and the open line live in the URL. */
export function FinanceLedgerView() {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-slate-500">Loading ledger…</div>}>
      <LedgerBody />
    </Suspense>
  );
}
