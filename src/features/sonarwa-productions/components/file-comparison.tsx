'use client';

import { useMemo, useState } from 'react';
import type {
  SonarwaApplicationOnlyRow,
  SonarwaFileComparison,
  SonarwaFileMatchRow,
  SonarwaFileOnlyRow,
} from '../domain';

type Group = 'matches' | 'fileOnly' | 'applicationsOnly';

const PAGE_SIZE = 20;

function rwf(value: number): string {
  return `${Math.round(value).toLocaleString('en-US')} RWF`;
}

function percent(score: number): string {
  return `${Math.round(score * 100)}%`;
}

function fileReason(reason: SonarwaFileOnlyRow['unmatchedReason']): string {
  if (reason === 'NAME') return 'Contract found, name under 90%';
  if (reason === 'MISSING_CONTRACT') return 'Contract missing';
  return 'No application in this date range';
}

function sourceLabel(source: string | null): string {
  if (source === 'COMMISSION_LINE') return 'Commission request';
  if (source === 'LEDGER') return 'Ledger';
  return source || '—';
}

function statusLabel(status: string | null): string {
  if (!status) return '—';
  return status.replace(/_/g, ' ').toLowerCase();
}

function includes(query: string, parts: Array<string | null | undefined>): boolean {
  if (!query) return true;
  const haystack = parts.filter(Boolean).join(' ').toLowerCase();
  return haystack.includes(query);
}

export function SonarwaFileComparisonPanel({
  data,
  lockedGroup,
}: {
  data: SonarwaFileComparison | null;
  /** When set, this is one tab. The group cards and title card are not shown. */
  lockedGroup?: 'fileOnly' | 'applicationsOnly';
}) {
  const group = lockedGroup ?? 'matches';
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const needle = query.trim().toLowerCase();

  const rows = useMemo(() => {
    if (!data) return [];
    if (group === 'matches') {
      return data.matches.filter((row) =>
        includes(needle, [
          row.contractRaw,
          row.contractKey,
          row.fileClientName,
          row.applicationClientName,
          row.vetName,
          row.batchNumber,
        ]),
      );
    }
    if (group === 'fileOnly') {
      return data.fileOnly.filter((row) =>
        includes(needle, [row.contractRaw, row.contractKey, row.clientName]),
      );
    }
    return data.applicationsOnly.filter((row) =>
      includes(needle, [row.contract, row.contractKey, row.clientName, row.vetName, row.batchNumber]),
    );
  }, [data, group, needle]);

  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount);
  const visible = rows.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  if (!data) {
    return (
      <p className="py-8 text-sm text-slate-600">
        Upload a SONARWA sheet, or open one from Uploaded sheets, to see this list.
      </p>
    );
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-600">
        {data.sourceFileName}
        {data.dateRange.summary ? ` · ${data.dateRange.summary}` : ''}
        {data.truncated ? ' · showing the first 2,000 rows' : ''}
      </p>
      {data.warnings.length ? (
        <ul className="space-y-1 text-xs text-amber-950">
          {data.warnings.slice(0, 4).map((warning) => (
            <li key={warning}>{warning}</li>
          ))}
        </ul>
      ) : null}
      <GroupTable
        rows={visible}
        group={group}
        query={query}
        onQuery={(value) => {
          setQuery(value);
          setPage(1);
        }}
        pageCount={pageCount}
        safePage={safePage}
        total={rows.length}
        onPage={setPage}
      />
    </div>
  );
}

function GroupTable({
  rows,
  group,
  query,
  onQuery,
  pageCount,
  safePage,
  total,
  onPage,
}: {
  rows: Array<SonarwaFileMatchRow | SonarwaFileOnlyRow | SonarwaApplicationOnlyRow>;
  group: Group;
  query: string;
  onQuery: (value: string) => void;
  pageCount: number;
  safePage: number;
  total: number;
  onPage: (page: number) => void;
}) {
  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div className="flex flex-col gap-3 border-b border-slate-200 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <label className="text-sm">
          <span className="sr-only">Search this list</span>
          <input
            value={query}
            onChange={(event) => onQuery(event.target.value)}
            placeholder="Search contract, client, or vet"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 sm:w-72"
          />
        </label>
        <p className="text-xs text-slate-500">
          {total} row{total === 1 ? '' : 's'}
          {total > PAGE_SIZE ? ` · page ${safePage} of ${pageCount}` : ''}
        </p>
      </div>
      {rows.length === 0 ? (
        <p className="px-4 py-8 text-sm text-slate-500">Nothing in this list for that search.</p>
      ) : (
        <div className="overflow-x-auto">
          {group === 'matches' ? <MatchTable rows={rows as SonarwaFileMatchRow[]} /> : null}
          {group === 'fileOnly' ? <FileOnlyTable rows={rows as SonarwaFileOnlyRow[]} /> : null}
          {group === 'applicationsOnly' ? (
            <ApplicationTable rows={rows as SonarwaApplicationOnlyRow[]} />
          ) : null}
        </div>
      )}
      {pageCount > 1 ? (
        <div className="flex items-center justify-end gap-2 border-t border-slate-100 px-4 py-3">
          <button
            type="button"
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium disabled:opacity-40"
            disabled={safePage <= 1}
            onClick={() => onPage(safePage - 1)}
          >
            Previous
          </button>
          <button
            type="button"
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium disabled:opacity-40"
            disabled={safePage >= pageCount}
            onClick={() => onPage(safePage + 1)}
          >
            Next
          </button>
        </div>
      ) : null}
    </div>
  );
}

function MatchTable({ rows }: { rows: SonarwaFileMatchRow[] }) {
  return (
    <table className="min-w-full text-left text-sm">
      <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
        <tr>
          <th className="px-3 py-2 font-medium">Contract</th>
          <th className="px-3 py-2 font-medium">SONARWA client</th>
          <th className="px-3 py-2 font-medium">Ezinsure client</th>
          <th className="px-3 py-2 font-medium">Name</th>
          <th className="px-3 py-2 font-medium">Prod date</th>
          <th className="px-3 py-2 font-medium text-right">SONARWA paid</th>
          <th className="px-3 py-2 font-medium text-right">Our vet commission</th>
          <th className="px-3 py-2 font-medium">Application</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={`${row.applicationId}-${row.contractKey}`} className="border-t border-slate-100">
            <td className="px-3 py-2 font-mono text-[11px]">{row.contractRaw || row.contractKey}</td>
            <td className="px-3 py-2">{row.fileClientName || '—'}</td>
            <td className="px-3 py-2">{row.applicationClientName || '—'}</td>
            <td className="px-3 py-2">{percent(row.nameScore)}</td>
            <td className="px-3 py-2 whitespace-nowrap">{row.prodDate || '—'}</td>
            <td className="px-3 py-2 text-right tabular-nums">{rwf(row.sonarwaAmount)}</td>
            <td className="px-3 py-2 text-right tabular-nums">{rwf(row.applicationVetCommission)}</td>
            <td className="px-3 py-2 text-xs text-slate-600">
              <div>{row.vetName || sourceLabel(row.applicationSource)}</div>
              <div>{row.batchNumber || '—'} · {statusLabel(row.batchStatus)}</div>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function FileOnlyTable({ rows }: { rows: SonarwaFileOnlyRow[] }) {
  return (
    <table className="min-w-full text-left text-sm">
      <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
        <tr>
          <th className="px-3 py-2 font-medium">Contract</th>
          <th className="px-3 py-2 font-medium">Client on the file</th>
          <th className="px-3 py-2 font-medium">Prod date</th>
          <th className="px-3 py-2 font-medium text-right">SONARWA paid</th>
          <th className="px-3 py-2 font-medium">Why it did not match</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={`${row.rowIndex}-${row.contractKey}`} className="border-t border-slate-100">
            <td className="px-3 py-2 font-mono text-[11px]">{row.contractRaw || row.contractKey}</td>
            <td className="px-3 py-2">{row.clientName || '—'}</td>
            <td className="px-3 py-2 whitespace-nowrap">{row.prodDate || '—'}</td>
            <td className="px-3 py-2 text-right tabular-nums">{rwf(row.sonarwaAmount)}</td>
            <td className="px-3 py-2 text-xs text-slate-600">{fileReason(row.unmatchedReason)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function ApplicationTable({ rows }: { rows: SonarwaApplicationOnlyRow[] }) {
  return (
    <table className="min-w-full text-left text-sm">
      <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
        <tr>
          <th className="px-3 py-2 font-medium">Contract</th>
          <th className="px-3 py-2 font-medium">Client</th>
          <th className="px-3 py-2 font-medium">Prod date</th>
          <th className="px-3 py-2 font-medium text-right">Vet commission</th>
          <th className="px-3 py-2 font-medium">Where</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.id} className="border-t border-slate-100">
            <td className="px-3 py-2 font-mono text-[11px]">{row.contract || row.contractKey || '—'}</td>
            <td className="px-3 py-2">{row.clientName || '—'}</td>
            <td className="px-3 py-2 whitespace-nowrap">{row.prodDate || '—'}</td>
            <td className="px-3 py-2 text-right tabular-nums">{rwf(row.vetCommission)}</td>
            <td className="px-3 py-2 text-xs text-slate-600">
              <div>{row.vetName || sourceLabel(row.applicationSource)}</div>
              <div>{row.batchNumber || sourceLabel(row.applicationSource)} · {statusLabel(row.batchStatus)}</div>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
