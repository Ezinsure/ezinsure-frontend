'use client';

import { useMemo, useState } from 'react';
import type { SonarwaReconciliation, SonarwaReconciliationRow } from '../domain';

type Filter = 'ALL' | 'MATCH' | 'NO_MATCH';

function reasonLabel(row: SonarwaReconciliationRow): string {
  if (row.match === 'MATCH') return 'Matches Ezinsure';
  if (row.reason === 'CLIENT_NAME') return 'Contract found, client name does not match';
  if (row.reason === 'NOT_IN_EZINSURE') return 'In SONARWA, not in Ezinsure';
  if (row.reason === 'NOT_IN_SONARWA') return 'In Ezinsure, not in SONARWA';
  return 'Does not match';
}

export function SonarwaReconciliationTable({
  data,
}: {
  data: SonarwaReconciliation | null;
}) {
  const [filter, setFilter] = useState<Filter>('ALL');
  const rows = useMemo(() => {
    const source = data?.rows ?? [];
    if (filter === 'ALL') return source;
    return source.filter((row) => row.match === filter);
  }, [data, filter]);

  return (
    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div className="flex flex-col gap-3 border-b border-slate-200 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">SONARWA match</h2>
          <p className="mt-1 text-xs text-slate-500">
            A line matches when the contract number and the client name are the same in SONARWA and in Ezinsure.
            {data
              ? ` ${data.counts.matched} match, ${data.counts.unmatched} do not.`
              : ''}
            {data?.truncated ? ' Showing the first 2000 lines.' : ''}
          </p>
        </div>
        <div className="flex gap-1">
          {(
            [
              ['ALL', 'All'],
              ['MATCH', 'Match'],
              ['NO_MATCH', 'Do not match'],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => setFilter(value)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
                filter === value
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {!data || rows.length === 0 ? (
        <p className="px-4 py-6 text-sm text-slate-500">
          No lines for this filter. Post a SONARWA file for the month to compare it with Ezinsure.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-3 py-2 font-medium">Result</th>
                <th className="px-3 py-2 font-medium">Contract</th>
                <th className="px-3 py-2 font-medium">SONARWA client</th>
                <th className="px-3 py-2 font-medium">Ezinsure client</th>
                <th className="px-3 py-2 font-medium">Where</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => (
                <tr key={`${row.contractKey}-${row.ezinsureSource ?? 'sonarwa'}-${index}`} className="border-t border-slate-100">
                  <td className="px-3 py-2">
                    <span
                      className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
                        row.match === 'MATCH'
                          ? 'bg-emerald-50 text-emerald-800'
                          : 'bg-amber-50 text-amber-800'
                      }`}
                    >
                      {reasonLabel(row)}
                    </span>
                  </td>
                  <td className="px-3 py-2 font-mono text-[11px]">
                    {row.contractRaw || row.contractKey}
                  </td>
                  <td className="px-3 py-2">{row.sonarwaClientName || '—'}</td>
                  <td className="px-3 py-2">{row.ezinsureClientName || '—'}</td>
                  <td className="px-3 py-2 text-slate-600">
                    {row.ezinsureLabel || row.ezinsureSource || 'SONARWA only'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
