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

type ProductionsTab = 'reimbursed' | 'fileOnly' | 'oursOnly' | 'sheets';

const TABS: Array<{ id: ProductionsTab; label: string }> = [
  { id: 'reimbursed', label: 'Paid by SONARWA' },
  { id: 'fileOnly', label: 'SONARWA only' },
  { id: 'oursOnly', label: 'Ezinsure only' },
  { id: 'sheets', label: 'Upload history' },
];

function money(value: number): string {
  return `${value.toLocaleString('en-US')} RWF`;
}

function uploadedAt(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value || '—';
  return date.toLocaleString(undefined, {
    timeZone: 'Africa/Johannesburg',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function SonarwaProductionsPage() {
  const api = useSonarwaProductionsApi();
  const { user } = useAuth();
  const { showToast, ToastContainer } = useToast();
  const now = new Date();
  const [periodYear, setPeriodYear] = useState(now.getFullYear());
  const [periodMonth, setPeriodMonth] = useState(now.getMonth() + 1);
  const [summary, setSummary] = useState<SonarwaPeriodSummary | null>(null);
  const [sheets, setSheets] = useState<SonarwaProductionImport[]>([]);
  const [tab, setTab] = useState<ProductionsTab>('reimbursed');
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
      setSheets(
        [...allImports].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))),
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

      <div
        className="flex flex-wrap gap-1 border-b border-slate-200"
        role="tablist"
        aria-label="SONARWA productions"
      >
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            id={`sonarwa-tab-${item.id}`}
            aria-selected={tab === item.id}
            aria-controls={`sonarwa-panel-${item.id}`}
            tabIndex={tab === item.id ? 0 : -1}
            onClick={() => setTab(item.id)}
            className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--portal-primary)] ${
              tab === item.id
                ? 'border-[var(--portal-primary)] text-[var(--portal-primary)]'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div role="tabpanel" id={`sonarwa-panel-${tab}`} aria-labelledby={`sonarwa-tab-${tab}`}>
        {tab === 'reimbursed' ? (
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
        ) : null}
        {tab === 'fileOnly' ? (
          <SonarwaFileComparisonPanel data={comparison} lockedGroup="fileOnly" />
        ) : null}
        {tab === 'oursOnly' ? (
          <SonarwaFileComparisonPanel data={comparison} lockedGroup="applicationsOnly" />
        ) : null}
        {tab === 'sheets' ? (
          <UploadedSheets
            sheets={sheets}
            activeId={comparison?.importId ?? null}
            comparingId={comparingId}
            postingId={postingId}
            onOpen={(id) => {
              setTab('fileOnly');
              void handleCompare(id);
            }}
            onPost={(id) => void handlePost(id)}
          />
        ) : null}
      </div>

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
          setTab('fileOnly');
          showToast('File scanned and saved to the upload history.', 'success');
          void reload();
        }}
        defaultYear={periodYear}
        defaultMonth={periodMonth}
      />
    </div>
  );
}

function UploadedSheets({
  sheets,
  activeId,
  comparingId,
  postingId,
  onOpen,
  onPost,
}: {
  sheets: SonarwaProductionImport[];
  activeId: string | null;
  comparingId: string | null;
  postingId: string | null;
  onOpen: (id: string) => void;
  onPost: (id: string) => void;
}) {
  if (!sheets.length) {
    return (
      <p className="py-8 text-sm text-slate-600">
        No sheets have been uploaded yet. Import file saves each workbook on the server.
      </p>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="min-w-full text-left text-sm">
        <thead className="text-xs uppercase tracking-wide text-slate-500">
          <tr>
            <th className="px-3 py-2 font-medium">Sheet</th>
            <th className="px-3 py-2 font-medium">Uploaded</th>
            <th className="px-3 py-2 font-medium">Lines</th>
            <th className="px-3 py-2 font-medium">Date range</th>
            <th className="px-3 py-2 font-medium">Status</th>
            <th className="px-3 py-2 font-medium" />
          </tr>
        </thead>
        <tbody>
          {sheets.map((row) => (
            <tr key={row.id} className="border-t border-slate-100">
              <td className="px-3 py-2">
                <div className="font-medium text-slate-900">{row.sourceFileName}</div>
                <div className="text-xs text-slate-500">
                  {row.createdByName}
                  {row.postedByName ? ` · posted by ${row.postedByName}` : ''}
                </div>
              </td>
              <td className="px-3 py-2 whitespace-nowrap">{uploadedAt(row.createdAt)}</td>
              <td className="px-3 py-2 tabular-nums">{row.contractCount}</td>
              <td className="px-3 py-2 text-xs text-slate-600">
                {row.dateRangeFrom && row.dateRangeTo
                  ? `${row.dateRangeFrom} to ${row.dateRangeTo}`
                  : row.periodYear
                    ? periodLabel(row.periodYear, row.periodMonth)
                    : '—'}
              </td>
              <td className="px-3 py-2 text-xs uppercase tracking-wide text-slate-500">
                {activeId === row.id ? 'Showing' : row.status}
              </td>
              <td className="px-3 py-2">
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={comparingId === row.id}
                    onClick={() => onOpen(row.id)}
                  >
                    {comparingId === row.id ? (
                      <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />
                    ) : null}
                    Use this sheet
                  </Button>
                  {row.status === 'DRAFT' ? (
                    <Button
                      size="sm"
                      disabled={postingId === row.id}
                      onClick={() => onPost(row.id)}
                    >
                      {postingId === row.id ? (
                        <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />
                      ) : null}
                      Post
                    </Button>
                  ) : null}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
