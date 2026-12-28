'use client';

import { useCallback, useState } from 'react';
import { formatMoney } from '@/utils/money';
import { DataExportActions } from '@/components/ui/data-export-actions';
import { useToast } from '@/components/ui/toast';
import { collectAllPages } from '../api/collect-pages';
import { useFinanceLedgerApi } from '../api/use-finance-ledger-api';
import { useAsyncResource } from '../hooks/use-async-resource';
import type { LedgerLine, Payout } from '../domain';
import { Drawer } from '../ui/drawer';
import { ErrorState } from '../ui/state-panels';
import { formatLocalDate, formatLocalDateTime } from '../ui/format-local-date';
import { MoneyCell } from '../ui/money-cell';
import { Skeleton } from '../ui/skeleton';
import { exportPayoutVetsToExcel, exportPayoutVetsToPdf } from './payout-export';
import { PayoutStatusChip } from './payout-status-chip';

interface PayoutDetailDrawerProps {
  payoutId: string | undefined;
  onClose: () => void;
  onMarkPaid: () => void;
  onCancel: () => void;
}

function LinesSection({
  lines,
  loading,
  error,
  onRetry,
}: {
  lines: LedgerLine[] | undefined;
  loading: boolean;
  error: string | undefined;
  onRetry: () => void;
}) {
  if (error) return <ErrorState message={error} onRetry={onRetry} />;
  if (loading || !lines) return <Skeleton className="h-32 w-full" />;
  if (!lines.length) {
    return <p className="text-sm text-slate-500">No lines on this payout.</p>;
  }

  return (
    <div className="max-h-64 overflow-auto rounded-xl border border-slate-200">
      <table className="min-w-full text-left text-sm">
        <caption className="sr-only">Lines included in this payout</caption>
        <thead className="sticky top-0 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
          <tr>
            <th className="px-3 py-2 font-medium">Contract</th>
            <th className="px-3 py-2 font-medium">Chip / tag</th>
            <th className="px-3 py-2 font-medium">Client</th>
            <th className="px-3 py-2 font-medium">Vet</th>
            <th className="px-3 py-2 font-medium text-right">Vet commission</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {lines.map((line) => (
            <tr key={line.id} className="hover:bg-slate-50/80">
              <td className="px-3 py-2 font-mono text-slate-900">{line.contractNumber}</td>
              <td className="px-3 py-2 font-mono text-xs text-slate-600">
                {line.microchipNumber?.trim() || '—'}
              </td>
              <td className="px-3 py-2 text-slate-800">{line.clientName}</td>
              <td className="px-3 py-2 text-slate-700">{line.vet.name}</td>
              <td className="px-3 py-2">
                <MoneyCell value={line.vetCommission} className="font-medium" />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function DetailBody({
  payoutId,
  onMarkPaid,
  onCancel,
}: {
  payoutId: string;
  onMarkPaid: () => void;
  onCancel: () => void;
}) {
  const api = useFinanceLedgerApi();
  const { showToast } = useToast();
  const [exportError, setExportError] = useState<string>();

  const payoutFetcher = useCallback(
    (signal: AbortSignal) => api.getPayout(payoutId, { signal }),
    [api, payoutId],
  );
  const vetsFetcher = useCallback(
    (signal: AbortSignal) =>
      collectAllPages((page) =>
        api.listPayoutVets(
          payoutId,
          { page, pageSize: 100, sort: '-amount' },
          { signal },
        ),
      ),
    [api, payoutId],
  );
  const linesFetcher = useCallback(
    (signal: AbortSignal) =>
      collectAllPages((page) =>
        api.listLines(
          {
            module: 'livestock',
            payoutId,
            page,
            pageSize: 100,
            sort: 'contractNumber',
          },
          { signal },
        ),
      ),
    [api, payoutId],
  );

  const payout = useAsyncResource(payoutFetcher);
  const vets = useAsyncResource(vetsFetcher);
  const lines = useAsyncResource(linesFetcher);

  const runExport = async (kind: 'excel' | 'pdf') => {
    setExportError(undefined);
    if (!payout.data || !vets.data) return;
    if (payout.data.status !== 'PREPARED') {
      setExportError('Only prepared payouts can be exported for payment.');
      return;
    }
    try {
      const input = { payout: payout.data, vets: vets.data.data };
      if (kind === 'excel') await exportPayoutVetsToExcel(input);
      else await exportPayoutVetsToPdf(input);
      showToast(`Exported ${vets.data.data.length} vet payment row(s).`, 'success');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Export failed.';
      setExportError(message);
      showToast(message, 'error');
    }
  };

  if (payout.error) return <ErrorState message={payout.error} onRetry={payout.reload} />;
  if (payout.loading || !payout.data) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-5 w-40" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  const row: Payout = payout.data;
  const canExport = row.status === 'PREPARED' && Boolean(vets.data?.data.length);

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-base font-semibold text-slate-900">{row.payoutNumber}</span>
        <PayoutStatusChip status={row.status} />
      </div>

      <dl className="grid grid-cols-2 gap-3 text-sm">
        <div>
          <dt className="text-xs uppercase tracking-wide text-slate-500">Total</dt>
          <dd className="mt-0.5 text-lg font-semibold tabular-nums text-slate-900">
            {formatMoney(row.totalAmount)}
          </dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-wide text-slate-500">Scope</dt>
          <dd className="mt-0.5 text-slate-800">
            {row.vetCount} vet{row.vetCount === 1 ? '' : 's'} · {row.lineCount} line
            {row.lineCount === 1 ? '' : 's'}
          </dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-wide text-slate-500">Prepared</dt>
          <dd className="mt-0.5 text-slate-800">{formatLocalDateTime(row.preparedAt)}</dd>
          <dd className="text-xs text-slate-500">{row.preparedBy.name}</dd>
        </div>
        {row.paidAt ? (
          <div>
            <dt className="text-xs uppercase tracking-wide text-slate-500">Paid</dt>
            <dd className="mt-0.5 text-slate-800">{formatLocalDate(row.paidAt)}</dd>
            {row.paidBy ? <dd className="text-xs text-slate-500">{row.paidBy.name}</dd> : null}
          </div>
        ) : null}
        {row.cancelReason ? (
          <div className="col-span-2">
            <dt className="text-xs uppercase tracking-wide text-slate-500">Cancel reason</dt>
            <dd className="mt-0.5 text-slate-800">{row.cancelReason}</dd>
          </div>
        ) : null}
        {row.notes ? (
          <div className="col-span-2">
            <dt className="text-xs uppercase tracking-wide text-slate-500">Notes</dt>
            <dd className="mt-0.5 text-slate-800">{row.notes}</dd>
          </div>
        ) : null}
      </dl>

      {row.status === 'PREPARED' ? (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onMarkPaid}
            className="cursor-pointer rounded-lg bg-[var(--portal-primary)] px-3 py-2 text-sm font-medium text-white"
          >
            Mark paid
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="cursor-pointer rounded-lg border border-rose-300 px-3 py-2 text-sm font-medium text-rose-700"
          >
            Cancel payout
          </button>
          <DataExportActions
            disabled={!canExport || vets.loading}
            onExportExcel={() => runExport('excel')}
            onExportPdf={() => runExport('pdf')}
            excelLabel="Export payment Excel"
            pdfLabel="Export payment PDF"
          />
        </div>
      ) : null}
      {exportError ? <p className="text-xs text-rose-600">{exportError}</p> : null}
      {row.status === 'PREPARED' ? (
        <p className="text-xs text-slate-500">
          Review every line below, then export one row per vet for bank / mobile-money payment.
        </p>
      ) : null}

      <section aria-label="Lines in this payout" className="space-y-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
          Lines in this payout
          {lines.data ? ` (${lines.data.data.length})` : ''}
        </h3>
        <LinesSection
          lines={lines.data?.data}
          loading={lines.loading}
          error={lines.error}
          onRetry={lines.reload}
        />
      </section>

      <section aria-label="Vets in this payout">
        <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Vets</h3>
        {vets.error ? (
          <ErrorState message={vets.error} onRetry={vets.reload} />
        ) : vets.loading || !vets.data ? (
          <Skeleton className="h-24 w-full" />
        ) : (
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
            {vets.data.data.map((vet) => (
              <li key={vet.id} className="flex items-start justify-between gap-3 px-3 py-2.5 text-sm">
                <div className="min-w-0">
                  <p className="font-medium text-slate-900">{vet.name}</p>
                  <p className="text-xs text-slate-500">
                    {vet.lineCount} line{vet.lineCount === 1 ? '' : 's'}
                    {vet.phoneNumber ? ` · ${vet.phoneNumber}` : ''}
                    {vet.district ? ` · ${vet.district}` : ''}
                    {vet.bankName ? ` · ${vet.bankName}` : ''}
                    {vet.bankAccountNumber ? ` · ${vet.bankAccountNumber}` : ''}
                    {vet.paymentReference ? ` · ref ${vet.paymentReference}` : ''}
                  </p>
                </div>
                <MoneyCell value={vet.amount} className="shrink-0 font-medium" />
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

export function PayoutDetailDrawer({ payoutId, onClose, onMarkPaid, onCancel }: PayoutDetailDrawerProps) {
  return (
    <Drawer open={Boolean(payoutId)} onClose={onClose} title="Payout details" eyebrow="Payout">
      {payoutId ? (
        <DetailBody payoutId={payoutId} onMarkPaid={onMarkPaid} onCancel={onCancel} />
      ) : null}
    </Drawer>
  );
}
