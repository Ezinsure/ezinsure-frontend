'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Loader2, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { useAuth } from '@/context/AuthContext';
import { useSonarwaProductionsApi } from './api';
import { SonarwaFileComparisonPanel } from './components/file-comparison';
import { SonarwaProductionsImportWizard } from './components/import-wizard';
import { SonarwaReconciliationTable } from './components/reconciliation-table';
import { SonarwaReimbursedApplications } from './components/reimbursed-applications';
import {
  periodLabel,
  type SonarwaFileComparison,
  type SonarwaPeriodSummary,
  type SonarwaProductionContract,
  type SonarwaProductionImport,
  type SonarwaReconciliation,
  type SonarwaReimbursementDesk,
} from './domain';

function money(value: number): string {
  return `${value.toLocaleString('en-US')} RWF`;
}

export function SonarwaProductionsPage() {
  const api = useSonarwaProductionsApi();
  const { user } = useAuth();
  const { showToast, ToastContainer } = useToast();
  const now = new Date();
  const [periodYear, setPeriodYear] = useState(now.getFullYear());
  const [periodMonth, setPeriodMonth] = useState(now.getMonth() + 1);
  const [summary, setSummary] = useState<SonarwaPeriodSummary | null>(null);
  const [imports, setImports] = useState<SonarwaProductionImport[]>([]);
  const [fileDateImports, setFileDateImports] = useState<SonarwaProductionImport[]>([]);
  const [contracts, setContracts] = useState<SonarwaProductionContract[]>([]);
  const [reconciliation, setReconciliation] = useState<SonarwaReconciliation | null>(null);
  const [comparison, setComparison] = useState<SonarwaFileComparison | null>(null);
  const [desk, setDesk] = useState<SonarwaReimbursementDesk | null>(null);
  const [loading, setLoading] = useState(true);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [postingId, setPostingId] = useState<string | null>(null);
  const [comparingId, setComparingId] = useState<string | null>(null);
  const [marking, setMarking] = useState(false);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const [nextSummary, nextImports, nextContracts, nextReconciliation, nextDesk, allImports] = await Promise.all([
        api.getPeriodSummary(periodYear, periodMonth),
        api.listImports({ periodYear, periodMonth }),
        api.listContracts({ periodYear, periodMonth }),
        api.getReconciliation(periodYear, periodMonth).catch(() => null),
        api.getReimbursements().catch(() => null),
        api.listImports().catch(() => [] as SonarwaProductionImport[]),
      ]);
      const postedIds = new Set(
        nextImports.filter((row) => row.status === 'POSTED').map((row) => row.id),
      );
      setSummary(nextSummary);
      setImports(nextImports);
      setFileDateImports(
        allImports.filter((row) => row.dateRangeSource === 'FILE_PROD_DATES').slice(0, 8),
      );
      setContracts(
        nextContracts.filter((row) => postedIds.has(row.importId)).slice(0, 100),
      );
      setReconciliation(nextReconciliation);
      if (nextDesk) setDesk(nextDesk);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Failed to load productions',
        'error',
      );
    } finally {
      setLoading(false);
    }
  }, [api, periodMonth, periodYear, showToast]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const cards = useMemo(() => {
    if (!summary) return [];
    return [
      {
        label: 'Imported vet portion',
        value: money(summary.importedVetCommission),
      },
      { label: 'Already paid to vets', value: money(summary.paidToVets) },
      {
        label: 'Still owed to vets',
        value: money(summary.stillOwedToVets),
        emphasize: true,
      },
      {
        label: 'Company portion',
        value: money(summary.importedCompanyCommission),
      },
      { label: 'VAT', value: money(summary.importedVat) },
      { label: 'SONARWA total', value: money(summary.importedTotal) },
    ];
  }, [summary]);

  async function handleCompare(id: string) {
    setComparingId(id);
    try {
      setComparison(await api.getImportMatch(id));
      showToast('Comparison updated', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Comparison failed', 'error');
    } finally {
      setComparingId(null);
    }
  }

  async function handlePost(id: string) {
    setPostingId(id);
    try {
      await api.postImport(id, user?.fullName);
      showToast('Import posted', 'success');
      await reload();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Post failed', 'error');
    } finally {
      setPostingId(null);
    }
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
      <ToastContainer />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            SONARWA productions
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-600">
            Upload the commission file from SONARWA, see which applications it
            pays, and record reimbursement once SONARWA has settled a batch.
          </p>
        </div>
        <Button onClick={() => setWizardOpen(true)}>
          <Upload className="mr-2 h-4 w-4" />
          Import file
        </Button>
      </div>

      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <label className="text-sm">
          <span className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">
            Year
          </span>
          <input
            type="number"
            className="w-28 rounded-lg border border-slate-300 px-3 py-2"
            value={periodYear}
            onChange={(e) => setPeriodYear(Number(e.target.value) || periodYear)}
          />
        </label>
        <label className="text-sm">
          <span className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">
            Month
          </span>
          <select
            className="rounded-lg border border-slate-300 px-3 py-2"
            value={periodMonth}
            onChange={(e) => setPeriodMonth(Number(e.target.value))}
          >
            {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
              <option key={m} value={m}>
                {new Date(2000, m - 1, 1).toLocaleString(undefined, {
                  month: 'long',
                })}
              </option>
            ))}
          </select>
        </label>
        <p className="pb-2 text-sm text-slate-500">
          Viewing {periodLabel(periodYear, periodMonth)}
          {summary
            ? ` · ${summary.importCount} posted import${summary.importCount === 1 ? '' : 's'} · ${summary.contractCount} contracts`
            : ''}
        </p>
      </div>

      <SonarwaFileComparisonPanel data={comparison} />
      <SonarwaReimbursedApplications
        desk={desk}
        canMark={user?.role === 'FINANCE'}
        busy={marking}
        onMark={(input) => {
          setMarking(true);
          void api
            .markReimbursedBySonarwa(input)
            .then(async () => {
              showToast('Marked reimbursed by SONARWA', 'success');
              setDesk(await api.getReimbursements());
            })
            .catch((err: unknown) => {
              showToast(
                err instanceof Error ? err.message : 'Failed to mark reimbursed',
                'error',
              );
            })
            .finally(() => setMarking(false));
        }}
      />

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-slate-600">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading period…
        </div>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {cards.map((card) => (
              <div
                key={card.label}
                className={`rounded-xl border px-4 py-3 ${
                  card.emphasize
                    ? 'border-amber-200 bg-amber-50'
                    : 'border-slate-200 bg-white'
                }`}
              >
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  {card.label}
                </p>
                <p className="mt-1 text-lg font-semibold tabular-nums text-slate-900">
                  {card.value}
                </p>
              </div>
            ))}
          </div>

          {fileDateImports.length > 0 ? (
            <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              <div className="border-b border-slate-200 px-4 py-3">
                <h2 className="text-sm font-semibold text-slate-900">
                  Files compared by production dates
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  These uploads had no production month, so they are kept outside the month filter.
                </p>
              </div>
              <ul className="divide-y divide-slate-100">
                {fileDateImports.map((row) => (
                  <li
                    key={row.id}
                    className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div>
                      <p className="font-medium text-slate-900">{row.sourceFileName}</p>
                      <p className="text-xs text-slate-500">
                        {row.dateRangeFrom} to {row.dateRangeTo} · {row.contractCount} lines
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={comparingId === row.id}
                      onClick={() => void handleCompare(row.id)}
                    >
                      Show comparison
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-4 py-3">
              <h2 className="text-sm font-semibold text-slate-900">
                Imports for this period
              </h2>
            </div>
            {imports.length === 0 ? (
              <p className="px-4 py-8 text-sm text-slate-500">
                No imports yet for {periodLabel(periodYear, periodMonth)}.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {imports.map((row) => (
                  <li
                    key={row.id}
                    className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div>
                      <p className="font-medium text-slate-900">
                        {row.sourceFileName}{' '}
                        <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                          {row.status}
                        </span>
                      </p>
                      <p className="text-xs text-slate-500">
                        {row.contractCount} contracts · vet{' '}
                        {money(row.vetCommissionAmount)} · total{' '}
                        {money(row.totalAmount)} · by {row.createdByName}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={comparingId === row.id}
                      onClick={() => void handleCompare(row.id)}
                    >
                      {comparingId === row.id ? (
                        <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />
                      ) : null}
                      Show comparison
                    </Button>
                    {row.status === 'DRAFT' ? (
                      <Button
                        size="sm"
                        disabled={postingId === row.id}
                        onClick={() => void handlePost(row.id)}
                      >
                        {postingId === row.id ? (
                          <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />
                        ) : null}
                        Post import
                      </Button>
                    ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-4 py-3">
              <h2 className="text-sm font-semibold text-slate-900">
                Contracts in period
              </h2>
            </div>
            {contracts.length === 0 ? (
              <p className="px-4 py-8 text-sm text-slate-500">
                No posted contracts for this period yet.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500">
                    <tr>
                      <th className="px-3 py-2 font-medium">Date</th>
                      <th className="px-3 py-2 font-medium">Contract</th>
                      <th className="px-3 py-2 font-medium">Key</th>
                      <th className="px-3 py-2 font-medium">Client</th>
                      <th className="px-3 py-2 font-medium text-right">
                        Net premium
                      </th>
                      <th className="px-3 py-2 font-medium text-right">
                        Comm+VAT
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {contracts.map((row) => (
                      <tr key={row.id} className="border-t border-slate-100">
                        <td className="px-3 py-2">{row.transactionDate || '—'}</td>
                        <td className="px-3 py-2 font-mono text-[11px]">
                          {row.contractRaw}
                          {row.isRenewal ? (
                            <span className="ml-1 text-[10px] font-semibold uppercase text-sky-700">
                              RENV
                            </span>
                          ) : null}
                        </td>
                        <td className="px-3 py-2 font-mono">{row.contractKey}</td>
                        <td className="px-3 py-2">{row.clientName || '—'}</td>
                        <td className="px-3 py-2 text-right tabular-nums">
                          {row.netPremium.toLocaleString('en-US')}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums">
                          {row.commissionPlusVat.toLocaleString('en-US')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <SonarwaReconciliationTable data={reconciliation} />
        </>
      )}

      <SonarwaProductionsImportWizard
        open={wizardOpen}
        onClose={() => setWizardOpen(false)}
        onScanned={(result) => {
          setComparison(result);
          showToast('File scanned. Review the three groups below.', 'success');
          void reload();
        }}
        defaultYear={periodYear}
        defaultMonth={periodMonth}
      />
    </div>
  );
}
