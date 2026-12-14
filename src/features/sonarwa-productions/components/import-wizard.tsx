'use client';

import { useState } from 'react';
import { Loader2, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { useSonarwaProductionsApi } from '../api';
import type { SonarwaFileComparison } from '../domain';

type Props = {
  open: boolean;
  onClose: () => void;
  onScanned: (result: SonarwaFileComparison) => void;
  defaultYear: number;
  defaultMonth: number;
};

export function SonarwaProductionsImportWizard({
  open,
  onClose,
  onScanned,
  defaultYear,
  defaultMonth,
}: Props) {
  const api = useSonarwaProductionsApi();
  const { showToast, ToastContainer } = useToast();
  const [useMonth, setUseMonth] = useState(false);
  const [periodYear, setPeriodYear] = useState(defaultYear);
  const [periodMonth, setPeriodMonth] = useState(defaultMonth);
  const [file, setFile] = useState<File | null>(null);
  const [scanning, setScanning] = useState(false);

  if (!open) return null;

  async function handleScan() {
    if (!file) {
      showToast('Choose the Excel file from SONARWA', 'error');
      return;
    }
    setScanning(true);
    try {
      const result = await api.scanImport(
        file,
        useMonth ? { periodYear, periodMonth } : undefined,
      );
      onScanned(result);
      onClose();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to scan the file', 'error');
    } finally {
      setScanning(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <ToastContainer />
      <div className="flex max-h-[90vh] w-full max-w-lg flex-col rounded-xl bg-white shadow-xl">
        <div className="border-b border-slate-200 px-5 py-4">
          <h2 className="text-lg font-semibold text-slate-900">Import SONARWA file</h2>
          <p className="mt-1 text-sm leading-relaxed text-slate-600">
            The server reads the workbook, then matches each line to an application by
            contract number and client name.
          </p>
        </div>
        <div className="space-y-4 overflow-auto px-5 py-4">
          <label className="flex items-start gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              className="mt-1"
              checked={useMonth}
              onChange={(event) => setUseMonth(event.target.checked)}
            />
            <span>
              This import has a production month. Comparison will use that month.
              Leave this off to use the earliest and latest production dates in the file.
            </span>
          </label>
          {useMonth ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-sm">
                <span className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">
                  Year
                </span>
                <input
                  type="number"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                  value={periodYear}
                  onChange={(event) => setPeriodYear(Number(event.target.value) || defaultYear)}
                />
              </label>
              <label className="text-sm">
                <span className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">
                  Month
                </span>
                <select
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                  value={periodMonth}
                  onChange={(event) => setPeriodMonth(Number(event.target.value))}
                >
                  {Array.from({ length: 12 }, (_, index) => index + 1).map((month) => (
                    <option key={month} value={month}>
                      {new Date(2000, month - 1, 1).toLocaleString(undefined, { month: 'long' })}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          ) : null}
          <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-10 text-center">
            <Upload className="h-6 w-6 text-slate-500" />
            <span className="text-sm font-medium text-slate-800">
              {file ? file.name : 'Choose the .xls or .xlsx file from SONARWA'}
            </span>
            <input
              type="file"
              accept=".xls,.xlsx,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="sr-only"
              onChange={(event) => setFile(event.target.files?.[0] ?? null)}
            />
          </label>
        </div>
        <div className="flex items-center justify-between border-t border-slate-200 px-5 py-4">
          <Button variant="outline" onClick={onClose} disabled={scanning}>
            Cancel
          </Button>
          <Button onClick={() => void handleScan()} disabled={scanning || !file}>
            {scanning ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            Upload and compare
          </Button>
        </div>
      </div>
    </div>
  );
}
