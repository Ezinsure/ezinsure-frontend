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

function dayLabel(value: string | null): string {
  if (!value) return '—';
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return value;
  return `${match[3]}/${match[2]}/${match[1]}`;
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
}: {
  data: SonarwaFileComparison | null;
}) {
  const [group, setGroup] = useState<Group>('matches');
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

  function choose(next: Group) {
    setGroup(next);
    setPage(1);
  }

  if (!data) {
    return (
      <section className="rounded-xl border border-dashed border-slate-300 bg-white px-5 py-8">
        <h2 className="text-base font-semibold text-slate-900">SONARWA file comparison</h2>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">
          Use Import file to upload the commission file from SONARWA. The server reads it
          and sorts every line into matches, lines that are only in the file, and
          applications in the same production dates that the file does not cover.
        </p>
      </section>
    );
  }

  const cards: Array<{
    id: Group;
    title: string;
    count: number;
    detail: string;
    tone: string;
  }> = [
    {
      id: 'matches',
      title: 'Matches',
      count: data.counts.matches,
      detail: 'Same contract, client name at least 90%',
      tone: 'border-emerald-200 bg-emerald-50',
    },
    {
      id: 'fileOnly',
      title: 'Only in the SONARWA file',
      count: data.counts.fileOnly,
      detail: 'Paid in the file, no matching application',
      tone: 'border-amber-200 bg-amber-50',
    },
    {
      id: 'applicationsOnly',
      title: 'Only in Ezinsure',
      count: data.counts.applicationsOnly,
      detail: 'In the date range, missing from the file',
      tone: 'border-sky-200 bg-sky-50',
    },
  ];

  return (
    <section className="space-y-4">
      <div className="rounded-xl border border-slate-200 bg-white px-5 py-4">
        <h2 className="text-base font-semibold text-slate-900">SONARWA file comparison</h2>
        <p className="mt-1 text-sm text-slate-700">{data.sourceFileName}</p>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-slate-600">{data.dateRange.summary}</p>
        {data.dateRange.fileProdDateMin && data.dateRange.fileProdDateMax ? (
          <p className="mt-1 text-xs text-slate-500">
            Production dates in the file run from {dayLabel(data.dateRange.fileProdDateMin)} to{' '}
            {dayLabel(data.dateRange.fileProdDateMax)}.
          </p>
        ) : null}
        {data.truncated ? (
          <p className="mt-2 text-xs font-medium text-amber-800">
            Showing the first 2,000 rows in each group. The counts above include every row.
          </p>
        ) : null}
        {data.warnings.length ? (
          <ul className="mt-3 space-y-1 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-950">
            {data.warnings.slice(0, 6).map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        ) : null}
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        {cards.map((card) => (
          <button
            key={card.id}
            type="button"
            onClick={() => choose(card.id)}
            className={`rounded-xl border px-4 py-3 text-left ${card.tone} ${
              group === card.id ? 'ring-2 ring-slate-900' : ''
            }`}
          >
            <p className="text-xs font-medium uppercase tracking-wide text-slate-600">{card.title}</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">{card.count}</p>
            <p className="mt-1 text-xs text-slate-600">{card.detail}</p>
          </button>
        ))}
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-col gap-3 border-b border-slate-200 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <label className="text-sm">
            <span className="sr-only">Search this group</span>
            <input
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setPage(1);
              }}
              placeholder="Search contract, client, or vet"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 sm:w-72"
            />
          </label>
          <p className="text-xs text-slate-500">
            {rows.length} row{rows.length === 1 ? '' : 's'}
            {rows.length > PAGE_SIZE ? ` · page ${safePage} of ${pageCount}` : ''}
          </p>
        </div>
        {visible.length === 0 ? (
          <p className="px-4 py-8 text-sm text-slate-500">Nothing in this group for that search.</p>
        ) : (
          <div className="overflow-x-auto">
            {group === 'matches' ? (
              <MatchTable rows={visible as SonarwaFileMatchRow[]} />
            ) : null}
            {group === 'fileOnly' ? (
              <FileOnlyTable rows={visible as SonarwaFileOnlyRow[]} />
            ) : null}
            {group === 'applicationsOnly' ? (
              <ApplicationTable rows={visible as SonarwaApplicationOnlyRow[]} />
            ) : null}
          </div>
        )}
        {pageCount > 1 ? (
          <div className="flex items-center justify-end gap-2 border-t border-slate-100 px-4 py-3">
            <button
              type="button"
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium disabled:opacity-40"
              disabled={safePage <= 1}
              onClick={() => setPage(safePage - 1)}
            >
              Previous
            </button>
            <button
              type="button"
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium disabled:opacity-40"
              disabled={safePage >= pageCount}
              onClick={() => setPage(safePage + 1)}
            >
              Next
            </button>
          </div>
        ) : null}
      </div>
    </section>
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
