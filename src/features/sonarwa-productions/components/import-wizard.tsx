'use client';

import { useMemo, useState } from 'react';
import { Loader2, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { useSonarwaProductionsApi } from '../api';
import { periodLabel } from '../domain';
import { parseProductionsSheet } from '../parse-productions-sheet';

type Props = {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  defaultYear: number;
  defaultMonth: number;
  actorName?: string;
};

export function SonarwaProductionsImportWizard({
  open,
  onClose,
  onSaved,
  defaultYear,
  defaultMonth,
  actorName,
}: Props) {
  const api = useSonarwaProductionsApi();
  const { showToast, ToastContainer } = useToast();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [periodYear, setPeriodYear] = useState(defaultYear);
  const [periodMonth, setPeriodMonth] = useState(defaultMonth);
  const [file, setFile] = useState<File | null>(null);
  const [parsing, setParsing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [contracts, setContracts] = useState<
    Awaited<ReturnType<typeof parseProductionsSheet>>['contracts']
  >([]);
  const [fileSum, setFileSum] = useState<number | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [vetAmount, setVetAmount] = useState('');
  const [companyAmount, setCompanyAmount] = useState('');
  const [vatAmount, setVatAmount] = useState('');
  const [totalAmount, setTotalAmount] = useState('');

  const preview = useMemo(() => contracts.slice(0, 12), [contracts]);

  if (!open) return null;

  async function handleParse() {
    if (!file) {
      showToast('Choose a SONARWA productions Excel file', 'error');
      return;
    }
    setParsing(true);
    try {
      const result = await parseProductionsSheet(file);
      if (result.errors.length) {
        showToast(result.errors[0]!, 'error');
        return;
      }
      setContracts(result.contracts);
      setFileSum(result.fileCommissionPlusVatSum);
      setWarnings(result.warnings);
      if (result.fileCommissionPlusVatSum != null) {
        setTotalAmount(String(result.fileCommissionPlusVatSum));
      }
      setStep(3);
    } finally {
      setParsing(false);
    }
  }

  async function handleSave(postAfterSave: boolean) {
    const vet = Number(vetAmount);
    const company = Number(companyAmount);
    const vat = Number(vatAmount);
    const total = Number(totalAmount);
    if (![vet, company, vat, total].every((n) => Number.isFinite(n) && n >= 0)) {
      showToast('Enter valid non-negative amounts for all money fields', 'error');
      return;
    }
    if (!file) {
      showToast('Missing source file', 'error');
      return;
    }

    setSaving(true);
    try {
      const created = await api.createImport({
        periodYear,
        periodMonth,
        sourceFileName: file.name,
        vetCommissionAmount: vet,
        companyCommissionAmount: company,
        vatAmount: vat,
        totalAmount: total,
        fileCommissionPlusVatSum: fileSum,
        contracts,
        createdByName: actorName,
      });
      if (postAfterSave) {
        await api.postImport(created.id, actorName);
        showToast('Import posted for the selected period', 'success');
      } else {
        showToast('Import saved as draft', 'success');
      }
      onSaved();
      onClose();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save import', 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <ToastContainer />
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col rounded-xl bg-white shadow-xl">
        <div className="border-b border-slate-200 px-5 py-4">
          <h2 className="text-lg font-semibold text-slate-900">
            Import SONARWA productions
          </h2>
          <p className="text-sm text-slate-500">
            Step {step} of 3 — {periodLabel(periodYear, periodMonth)}
          </p>
        </div>

        <div className="space-y-4 overflow-auto px-5 py-4">
          {step === 1 ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-sm">
                <span className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">
                  Year
                </span>
                <input
                  type="number"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                  value={periodYear}
                  onChange={(e) => setPeriodYear(Number(e.target.value) || defaultYear)}
                />
              </label>
              <label className="text-sm">
                <span className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">
                  Month
                </span>
                <select
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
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
            </div>
          ) : null}

          {step === 2 ? (
            <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-10 text-center">
              <Upload className="h-6 w-6 text-slate-500" />
              <span className="text-sm font-medium text-slate-800">
                {file ? file.name : 'Choose .xls / .xlsx productions file'}
              </span>
              <input
                type="file"
                accept=".xls,.xlsx,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                className="sr-only"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              />
            </label>
          ) : null}

          {step === 3 ? (
            <div className="space-y-4">
              <p className="text-sm text-slate-600">
                Parsed {contracts.length} contract
                {contracts.length === 1 ? '' : 's'}
                {fileSum != null
                  ? ` · file commission+VAT sum ${fileSum.toLocaleString('en-US')} RWF`
                  : ' · no file total detected (manual total only)'}
              </p>
              {warnings.length ? (
                <ul className="max-h-24 space-y-1 overflow-auto rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-900">
                  {warnings.slice(0, 8).map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
              ) : null}
              <div className="grid gap-3 sm:grid-cols-2">
                {(
                  [
                    ['Vet commission', vetAmount, setVetAmount],
                    ['Company commission', companyAmount, setCompanyAmount],
                    ['VAT', vatAmount, setVatAmount],
                    ['Total', totalAmount, setTotalAmount],
                  ] as const
                ).map(([label, value, setter]) => (
                  <label key={label} className="text-sm">
                    <span className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">
                      {label} (RWF)
                    </span>
                    <input
                      type="number"
                      min={0}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2"
                      value={value}
                      onChange={(e) => setter(e.target.value)}
                    />
                  </label>
                ))}
              </div>
              <div className="overflow-hidden rounded-xl border border-slate-200">
                <table className="min-w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500">
                    <tr>
                      <th className="px-3 py-2 font-medium">Contract</th>
                      <th className="px-3 py-2 font-medium">Key</th>
                      <th className="px-3 py-2 font-medium">Client</th>
                      <th className="px-3 py-2 font-medium text-right">
                        Comm+VAT
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.map((row) => (
                      <tr key={row.rowIndex} className="border-t border-slate-100">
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
                          {row.commissionPlusVat.toLocaleString('en-US')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}
        </div>

        <div className="flex items-center justify-between border-t border-slate-200 px-5 py-4">
          <Button
            variant="outline"
            onClick={() => {
              if (step === 1) onClose();
              else setStep((s) => (s === 3 ? 2 : 1));
            }}
            disabled={saving || parsing}
          >
            {step === 1 ? 'Cancel' : 'Back'}
          </Button>
          {step === 1 ? (
            <Button onClick={() => setStep(2)}>Continue</Button>
          ) : null}
          {step === 2 ? (
            <Button onClick={() => void handleParse()} disabled={parsing || !file}>
              {parsing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Parse & review
            </Button>
          ) : null}
          {step === 3 ? (
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                disabled={saving}
                onClick={() => void handleSave(false)}
              >
                Save draft
              </Button>
              <Button disabled={saving} onClick={() => void handleSave(true)}>
                {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                Save & post
              </Button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
