'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  CheckCircle2,
  ChevronLeft,
  Eye,
  FileSpreadsheet,
  Loader2,
  Search,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { MainLayout } from '@/components/ui/main-layout';
import { useToast } from '@/components/ui/toast';
import { useLivestockFinanceApi } from './api';
import type { LivestockFinanceDateRange, LivestockFinanceVet, LivestockFinanceVetTotals } from './domain';
import { DataExportActions } from '@/components/ui/data-export-actions';
import {
  exportFinanceSettlementToExcel,
  exportFinanceSettlementToPdf,
} from '@/shared/export/finance-settlement-exports';
import { downloadVetCommissionMemoExcel } from './export/vet-commission-memo-export';
import VetApplicationsModal from './components/vet-applications-modal';
import { todayDateInputValue } from '@/utils/date-formatter';
import { getFullMonthRange } from '@/utils/date-range';
import { formatMoney as formatCurrency } from '@/utils/money';

export default function LivestockPaymentInitiatedView() {
  const router = useRouter();
  const { getVetsCommissionBreakdown, markLivestockAsPaid } = useLivestockFinanceApi();
  const { showToast } = useToast();

  const [vets, setVets] = useState<LivestockFinanceVetTotals[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isMarkingPaid, setIsMarkingPaid] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [vetModalOpenFor, setVetModalOpenFor] = useState<LivestockFinanceVet | null>(null);
  const [selectedMonth, setSelectedMonth] = useState<number>(new Date().getMonth() + 1);
  const [selectedYear, setSelectedYear] = useState<number>(new Date().getFullYear());
  const [searchTerm, setSearchTerm] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);
  const [sortField, setSortField] = useState<
    'name' | 'bankName' | 'applicationsCount' | 'veterinaryCommission'
  >('veterinaryCommission');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('desc');

  const currentYear = useMemo(() => new Date().getFullYear(), []);
  const currentMonth = useMemo(() => new Date().getMonth() + 1, []);
  const availableYears = useMemo(() => Array.from({ length: 6 }, (_, idx) => currentYear - idx), [currentYear]);
  const monthNames = useMemo(
    () => ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
    [],
  );
  const selectedMonthLabel = useMemo(() => monthNames[selectedMonth - 1], [monthNames, selectedMonth]);
  const selectedRange = useMemo<LivestockFinanceDateRange>(
    () => getFullMonthRange(selectedYear, selectedMonth),
    [selectedMonth, selectedYear],
  );

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      setIsLoading(true);
      try {
        const rows = await getVetsCommissionBreakdown(selectedRange, 'PAYMENT_INITIATED');
        if (!cancelled) setVets(rows);
      } catch (err) {
        if (!cancelled) {
          setVets([]);
          showToast(
            err instanceof Error ? err.message : 'Failed to load initiated payments.',
            'error',
          );
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };
    run();
    return () => {
      cancelled = true;
    };
  }, [getVetsCommissionBreakdown, selectedRange.endDate, selectedRange.startDate, showToast]);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, selectedMonth, selectedYear, itemsPerPage]);

  useEffect(() => {
    if (selectedYear === currentYear && selectedMonth > currentMonth) {
      setSelectedMonth(currentMonth);
    }
  }, [currentMonth, currentYear, selectedMonth, selectedYear]);

  const totalBatchAmount = useMemo(
    () => vets.reduce((s, v) => s + Number(v.veterinaryCommission ?? 0), 0),
    [vets],
  );
  const hasInitiatedRows = useMemo(
    () => vets.some((v) => Number(v.applicationsCount ?? 0) > 0),
    [vets],
  );

  const filteredVets = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return vets;
    return vets.filter((v) => {
      const district = String(v.district ?? '').toLowerCase();
      return (
        v.name.toLowerCase().includes(q) ||
        (v.email ?? '').toLowerCase().includes(q) ||
        (v.phoneNumber ?? '').toLowerCase().includes(q) ||
        (v.bankName ?? '').toLowerCase().includes(q) ||
        (v.bankAccountNumber ?? '').toLowerCase().includes(q) ||
        district.includes(q)
      );
    });
  }, [searchTerm, vets]);

  const sortedVets = useMemo(() => {
    const rows = [...filteredVets];
    rows.sort((a, b) => {
      const aVal =
        sortField === 'applicationsCount' || sortField === 'veterinaryCommission'
          ? Number(a[sortField] ?? 0)
          : String(a[sortField] ?? '').toLowerCase();
      const bVal =
        sortField === 'applicationsCount' || sortField === 'veterinaryCommission'
          ? Number(b[sortField] ?? 0)
          : String(b[sortField] ?? '').toLowerCase();
      if (aVal < bVal) return sortDirection === 'asc' ? -1 : 1;
      if (aVal > bVal) return sortDirection === 'asc' ? 1 : -1;
      return 0;
    });
    return rows;
  }, [filteredVets, sortDirection, sortField]);

  const totalPages = Math.max(1, Math.ceil(sortedVets.length / itemsPerPage));
  const pagedVets = useMemo(() => {
    const start = (currentPage - 1) * itemsPerPage;
    return sortedVets.slice(start, start + itemsPerPage);
  }, [currentPage, itemsPerPage, sortedVets]);

  useEffect(() => {
    if (currentPage > totalPages) setCurrentPage(totalPages);
  }, [currentPage, totalPages]);

  const handleSort = (field: 'name' | 'bankName' | 'applicationsCount' | 'veterinaryCommission') => {
    if (sortField === field) {
      setSortDirection((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDirection(field === 'name' || field === 'bankName' ? 'asc' : 'desc');
    }
    setCurrentPage(1);
  };

  const SortIcon = ({
    field,
  }: {
    field: 'name' | 'bankName' | 'applicationsCount' | 'veterinaryCommission';
  }) => {
    if (sortField !== field) return <ArrowUpDown className="h-3.5 w-3.5 text-gray-400" />;
    return sortDirection === 'asc' ? (
      <ArrowUp className="h-3.5 w-3.5 text-indigo-600" />
    ) : (
      <ArrowDown className="h-3.5 w-3.5 text-indigo-600" />
    );
  };

  const settlementParams = () => ({
    rows: sortedVets.map((vet) => ({
      name: vet.name,
      email: vet.email,
      phoneNumber: vet.phoneNumber,
      bankName: vet.bankName,
      bankAccountNumber: vet.bankAccountNumber,
      district: vet.district,
      applicationsCount: vet.applicationsCount,
      totalCommission: vet.veterinaryCommission,
      netPremium: vet.netPremium,
    })),
    title: 'Livestock finance — payment initiated',
    filenameBase: 'livestock_finance_initiated',
    startDate: selectedRange.startDate,
    endDate: selectedRange.endDate,
    statusLabel: 'PAYMENT_INITIATED',
  });

  const exportExcel = async () => {
    if (!sortedVets.length) {
      showToast('No veterinarians to export for the selected month.', 'info');
      return;
    }
    await exportFinanceSettlementToExcel(settlementParams());
    showToast('Finance sheet exported to Excel.', 'success');
  };

  const exportPdf = async () => {
    if (!sortedVets.length) {
      showToast('No veterinarians to export for the selected month.', 'info');
      return;
    }
    await exportFinanceSettlementToPdf(settlementParams());
    showToast('Finance sheet exported to PDF.', 'success');
  };

  const exportMemo = async () => {
    if (vets.length === 0) {
      showToast('No veterinarians to export for the selected month.', 'info');
      return;
    }
    setIsExporting(true);
    try {
      await downloadVetCommissionMemoExcel(sortedVets, {
        fromName: 'Finance',
        date: todayDateInputValue(),
        dateRange: selectedRange,
      });
      showToast('Internal memo exported successfully.', 'success');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Export failed.';
      showToast(message, 'error');
    } finally {
      setIsExporting(false);
    }
  };

  const markSelectedMonthPaid = async () => {
    if (!hasInitiatedRows) {
      showToast('No payment-initiated applications in this month to mark as paid.', 'info');
      return;
    }
    setIsMarkingPaid(true);
    try {
      await markLivestockAsPaid(selectedRange);
      showToast('Applications marked as paid for the selected month.', 'success');
      const rows = await getVetsCommissionBreakdown(selectedRange, 'PAYMENT_INITIATED');
      setVets(rows);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to mark as paid.';
      showToast(message, 'error');
    } finally {
      setIsMarkingPaid(false);
    }
  };

  return (
    <MainLayout containerClass="p-0" fullWidth>
      <div className="container mx-auto px-4 py-8">
        <div className="mt-4 bg-gradient-to-r from-teal-900 via-emerald-900 to-indigo-800 text-white rounded-2xl shadow-xl lg:mt-6">
          <div className="max-w-7xl mx-auto px-4 py-6 sm:px-6">
            <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
              <div>
                <h1 className="text-3xl font-bold mb-1">Livestock Payment Initiated Console</h1>
                <p className="text-teal-100 text-sm">
                  Download Patrick-format internal memos and verify which applications build each vet total.
                  Snapshot values are frozen.
                </p>
              </div>
              <div className="flex gap-2 flex-col sm:flex-row">
                <DataExportActions
                  onExportExcel={exportExcel}
                  onExportPdf={exportPdf}
                  disabled={vets.length === 0}
                />
                <Button
                  variant="outline"
                  size="sm"
                  className="border-white/40 bg-transparent text-white hover:bg-white/10 gap-2"
                  onClick={exportMemo}
                  disabled={vets.length === 0 || isExporting}
                >
                  {isExporting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <FileSpreadsheet className="w-4 h-4" />
                  )}
                  Export memo
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="border-white/40 bg-transparent text-white hover:bg-white/10 gap-2"
                  onClick={() => router.push('/finance/livestock/payments')}
                >
                  <ChevronLeft className="w-4 h-4" />
                  Back to Payments
                </Button>
              </div>
            </div>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 xl:grid-cols-3 gap-4">
          <div className="xl:col-span-1 bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
            <div className="p-5 border-b border-gray-100">
              <h2 className="text-lg font-semibold text-gray-900">Monthly Batches</h2>
              <p className="text-sm text-gray-500">Select a month to load vet payout list.</p>
            </div>
            <div className="p-4">
              <div className="mb-3">
                <label className="block text-xs font-medium text-gray-600 mb-1">Year</label>
                <select
                  value={selectedYear}
                  onChange={(e) => setSelectedYear(Number(e.target.value))}
                  className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm bg-white"
                >
                  {availableYears.map((year) => (
                    <option key={year} value={year}>
                      {year}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {monthNames.map((month, idx) => {
                  const monthNumber = idx + 1;
                  const isActive = monthNumber === selectedMonth;
                  const isFutureMonth = selectedYear === currentYear && monthNumber > currentMonth;
                  return (
                    <button
                      key={month}
                      type="button"
                      onClick={() => setSelectedMonth(monthNumber)}
                      disabled={isFutureMonth}
                      className={`h-16 rounded-xl border text-sm font-semibold transition ${
                        isActive
                          ? 'border-indigo-300 bg-indigo-50 text-indigo-700 shadow-sm'
                          : 'border-gray-200 bg-white text-gray-700 hover:border-indigo-200 hover:bg-indigo-50/40'
                      } ${isFutureMonth ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'}`}
                    >
                      {month}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="xl:col-span-2 space-y-4">
            <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
              <div className="p-5 border-b border-gray-100 flex items-start justify-between gap-4">
                <div>
                  <h2 className="text-xl font-semibold text-gray-900">Vet Payout List</h2>
                  <p className="text-sm text-gray-500">
                    Payment-initiated applications for {selectedMonthLabel} {selectedYear}
                  </p>
                </div>
                <div className="text-right">
                  <div className="text-xs text-gray-500 uppercase tracking-wider">Total vet payout</div>
                  <div className="text-2xl font-bold text-gray-900 mt-1">
                    {formatCurrency(totalBatchAmount)}
                  </div>
                </div>
              </div>

              <div className="p-5">
                <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="relative w-full sm:flex-1 sm:min-w-0 sm:max-w-md">
                    <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                    <input
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      placeholder="Search vet, bank, district…"
                      className="w-full pl-10 pr-4 py-2.5 border border-gray-200 rounded-xl text-sm text-gray-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                  <Button
                    variant="primary"
                    size="sm"
                    className="w-full shrink-0 bg-emerald-600 hover:bg-emerald-500 text-white gap-2 sm:w-auto shadow-sm"
                    onClick={markSelectedMonthPaid}
                    disabled={isMarkingPaid || isLoading || !hasInitiatedRows}
                  >
                    {isMarkingPaid ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4" />
                    )}
                    Mark as paid
                  </Button>
                </div>

                {isLoading ? (
                  <div className="py-10 flex flex-col items-center justify-center">
                    <Loader2 className="w-10 h-10 text-indigo-600 animate-spin mb-3" />
                    <p className="text-gray-600">Loading veterinarians…</p>
                  </div>
                ) : sortedVets.length > 0 ? (
                  <>
                    <div className="overflow-x-auto rounded-xl border border-gray-100">
                      <table className="min-w-full divide-y divide-gray-200 text-xs">
                        <thead className="bg-slate-50">
                          <tr>
                            <th className="px-4 py-3 text-left font-semibold text-gray-600 uppercase tracking-wider">
                              <button type="button" onClick={() => handleSort('name')} className="inline-flex items-center gap-1.5">
                                Veterinarian
                                <SortIcon field="name" />
                              </button>
                            </th>
                            <th className="px-4 py-3 text-left font-semibold text-gray-600 uppercase tracking-wider">
                              <button type="button" onClick={() => handleSort('bankName')} className="inline-flex items-center gap-1.5">
                                Bank
                                <SortIcon field="bankName" />
                              </button>
                            </th>
                            <th className="px-4 py-3 text-left font-semibold text-gray-600 uppercase tracking-wider">
                              Contact
                            </th>
                            <th className="px-4 py-3 text-right font-semibold text-gray-600 uppercase tracking-wider">
                              <button type="button" onClick={() => handleSort('applicationsCount')} className="ml-auto inline-flex items-center gap-1.5">
                                Apps
                                <SortIcon field="applicationsCount" />
                              </button>
                            </th>
                            <th className="px-4 py-3 text-right font-semibold text-gray-600 uppercase tracking-wider">
                              <button type="button" onClick={() => handleSort('veterinaryCommission')} className="ml-auto inline-flex items-center gap-1.5">
                                Vet (10%)
                                <SortIcon field="veterinaryCommission" />
                              </button>
                            </th>
                            <th className="px-4 py-3 text-right font-semibold text-gray-600 uppercase tracking-wider">
                              Actions
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100 bg-white">
                          {pagedVets.map((v) => (
                            <tr key={v.vetId} className="hover:bg-indigo-50/40 transition-colors">
                              <td className="px-4 py-3">
                                <div className="font-semibold text-gray-900">{v.name}</div>
                                <div className="text-[11px] text-gray-500">{v.district || '—'}</div>
                              </td>
                              <td className="px-4 py-3">
                                <div className="font-medium text-gray-800">{v.bankName ?? '—'}</div>
                                <div className="text-[11px] text-gray-500">{v.bankAccountNumber ?? '—'}</div>
                              </td>
                              <td className="px-4 py-3">
                                <div className="font-medium text-gray-800">{v.email ?? '—'}</div>
                                <div className="text-[11px] text-gray-500">{v.phoneNumber ?? '—'}</div>
                              </td>
                              <td className="px-4 py-3 text-right font-medium text-gray-700">
                                {v.applicationsCount}
                              </td>
                              <td className="px-4 py-3 text-right font-semibold text-gray-900">
                                {formatCurrency(v.veterinaryCommission)}
                              </td>
                              <td className="px-4 py-3 text-right whitespace-nowrap">
                                <Button
                                  variant="outline"
                                  size="sm"
                                  className="gap-2"
                                  onClick={() => setVetModalOpenFor(v)}
                                >
                                  <Eye className="h-4 w-4" />
                                  <span className="hidden sm:inline">View</span>
                                </Button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    <div className="mt-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                      <div className="flex items-center gap-2 text-xs text-gray-600">
                        <span>Items per page</span>
                        <select
                          value={itemsPerPage}
                          onChange={(e) => setItemsPerPage(Number(e.target.value))}
                          className="rounded-lg border border-gray-200 px-2 py-1 text-xs"
                        >
                          {[5, 10, 20, 50].map((size) => (
                            <option key={size} value={size}>
                              {size}
                            </option>
                          ))}
                        </select>
                        <span>
                          Showing {sortedVets.length === 0 ? 0 : (currentPage - 1) * itemsPerPage + 1}-
                          {Math.min(currentPage * itemsPerPage, sortedVets.length)} of {sortedVets.length}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <Button variant="outline" size="sm" onClick={() => setCurrentPage((p) => Math.max(1, p - 1))} disabled={currentPage === 1}>
                          Previous
                        </Button>
                        <span className="text-xs text-gray-600">
                          Page {currentPage} of {totalPages}
                        </span>
                        <Button variant="outline" size="sm" onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))} disabled={currentPage === totalPages}>
                          Next
                        </Button>
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="py-10 text-center">
                    <p className="text-gray-600">
                      No payment was initiated for any applications in {selectedMonthLabel} {selectedYear}.
                    </p>
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 bg-white rounded-2xl shadow-sm border border-gray-100 p-5">
              <div>
                <div className="text-sm text-gray-600">Month status</div>
                <div className="font-semibold text-gray-900 text-lg">
                  {hasInitiatedRows ? 'Payment initiated (awaiting payment)' : 'No initiated payout'}
                </div>
              </div>
              <Button variant="outline" size="sm" onClick={exportMemo} disabled={vets.length === 0 || isExporting} className="gap-2">
                <FileSpreadsheet className="w-4 h-4" />
                Export
              </Button>
            </div>
          </div>
        </div>
      </div>

      <VetApplicationsModal
        isOpen={Boolean(vetModalOpenFor)}
        onClose={() => setVetModalOpenFor(null)}
        vet={vetModalOpenFor}
        range={selectedRange}
        applicationStatus="PAYMENT_INITIATED"
      />
    </MainLayout>
  );
}
