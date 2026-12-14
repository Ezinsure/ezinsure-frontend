'use client';

import { useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { SonarwaReimbursementDesk } from '../domain';

function rwf(value: number): string {
  return `${Math.round(value).toLocaleString('en-US')} RWF`;
}

function when(value: string | null): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString(undefined, {
    timeZone: 'Africa/Johannesburg',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function SonarwaReimbursedApplications({
  desk,
  canMark,
  busy,
  onMark,
}: {
  desk: SonarwaReimbursementDesk | null;
  canMark: boolean;
  busy: boolean;
  onMark: (input: { batchIds: string[]; reimbursedAt: string; reimbursementReference: string }) => void;
}) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [reimbursedAt, setReimbursedAt] = useState(() => new Date().toISOString().slice(0, 10));
  const [reference, setReference] = useState('');
  const [query, setQuery] = useState('');

  const applications = desk?.applications ?? [];
  const awaiting = desk?.awaiting ?? [];
  const needle = query.trim().toLowerCase();
  const visible = useMemo(
    () =>
      applications.filter((row) => {
        if (!needle) return true;
        return [row.clientName, row.contract, row.vetName, row.batchNumber, row.reimbursementReference]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
          .includes(needle);
      }),
    [applications, needle],
  );

  const selectedIds = [...selected].filter((id) => awaiting.some((batch) => batch.id === id));

  function toggle(id: string) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <section className="space-y-4">
      <div className="rounded-xl border border-slate-200 bg-white px-5 py-4">
        <h2 className="text-base font-semibold text-slate-900">Reimbursed by SONARWA</h2>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-slate-600">
          Every application SONARWA has reimbursed. Finance records a new reimbursement
          here, for batches that are waiting on SONARWA settlement.
        </p>
        <p className="mt-2 text-sm font-medium text-slate-800">
          {desk ? `${desk.reimbursedCount} reimbursed application${desk.reimbursedCount === 1 ? '' : 's'}` : 'Loading…'}
          {desk?.reimbursedTruncated ? ' · showing the first 2,000' : ''}
        </p>
      </div>

      {canMark ? (
        <div className="rounded-xl border border-slate-200 bg-white px-5 py-4">
          <h3 className="text-sm font-semibold text-slate-900">Mark reimbursed by SONARWA</h3>
          {awaiting.length === 0 ? (
            <p className="mt-2 text-sm text-slate-500">
              No batches are waiting on SONARWA reimbursement.
            </p>
          ) : (
            <div className="mt-3 space-y-3">
              <ul className="max-h-56 divide-y divide-slate-100 overflow-auto rounded-lg border border-slate-200">
                {awaiting.map((batch) => (
                  <li key={batch.id} className="flex items-start gap-3 px-3 py-2 text-sm">
                    <input
                      type="checkbox"
                      className="mt-1"
                      checked={selected.has(batch.id)}
                      onChange={() => toggle(batch.id)}
                      aria-label={`Select ${batch.batchNumber}`}
                    />
                    <div className="min-w-0">
                      <p className="font-medium text-slate-900">
                        {batch.batchNumber} · {batch.payeeName || 'Vet'}
                      </p>
                      <p className="text-xs text-slate-500">
                        {batch.lineCount} line{batch.lineCount === 1 ? '' : 's'} · vet {rwf(batch.vetCommission)}
                        {batch.exportReference ? ` · ${batch.exportReference}` : ''}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-sm">
                  <span className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">
                    Reimbursement date
                  </span>
                  <input
                    type="date"
                    value={reimbursedAt}
                    onChange={(event) => setReimbursedAt(event.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2"
                  />
                </label>
                <label className="text-sm sm:col-span-2">
                  <span className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">
                    SONARWA transaction ID
                  </span>
                  <input
                    value={reference}
                    onChange={(event) => setReference(event.target.value)}
                    placeholder="Bank remittance or transfer reference"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
                  />
                </label>
              </div>
              <Button
                disabled={busy || selectedIds.length === 0 || !reference.trim()}
                onClick={() =>
                  onMark({
                    batchIds: selectedIds,
                    reimbursedAt,
                    reimbursementReference: reference.trim(),
                  })
                }
              >
                {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                Mark {selectedIds.length || ''} reimbursed
              </Button>
            </div>
          )}
        </div>
      ) : null}

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-200 px-4 py-3">
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search reimbursed applications"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm sm:w-80"
          />
        </div>
        {visible.length === 0 ? (
          <p className="px-4 py-8 text-sm text-slate-500">No reimbursed applications to show.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-3 py-2 font-medium">Client</th>
                  <th className="px-3 py-2 font-medium">Contract</th>
                  <th className="px-3 py-2 font-medium">Prod date</th>
                  <th className="px-3 py-2 font-medium">Vet</th>
                  <th className="px-3 py-2 font-medium text-right">Vet commission</th>
                  <th className="px-3 py-2 font-medium">Reimbursed</th>
                  <th className="px-3 py-2 font-medium">Reference</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((row) => (
                  <tr key={row.id} className="border-t border-slate-100">
                    <td className="px-3 py-2">{row.clientName || '—'}</td>
                    <td className="px-3 py-2 font-mono text-[11px]">{row.contract || row.contractKey || '—'}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{row.prodDate || '—'}</td>
                    <td className="px-3 py-2">
                      <div>{row.vetName || '—'}</div>
                      <div className="text-xs text-slate-500">{row.batchNumber || '—'}</div>
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">{rwf(row.vetCommission)}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{when(row.reimbursedAt)}</td>
                    <td className="px-3 py-2 font-mono text-xs">{row.reimbursementReference || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
