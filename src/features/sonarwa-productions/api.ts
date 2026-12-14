'use client';

import { useCallback, useMemo } from 'react';
import { useApiClient } from '@/utils/apiClient';
import { EXTERNAL_VET_COMMISSION_ENDPOINTS } from '@/features/external-vet-commissions/endpoints';
import { parseClaimFormDate } from '@/features/external-vet-commissions/chip-history-conflicts';
import {
  assertImportAmountsConsistent,
  type CreateSonarwaProductionImportInput,
  type SonarwaPeriodSummary,
  type SonarwaProductionContract,
  type SonarwaProductionImport,
  type SonarwaProductionsLookupHit,
  type SonarwaReconciliation,
  type SonarwaReconciliationRow,
  type SonarwaApplicationOnlyRow,
  type SonarwaAwaitingBatch,
  type SonarwaDateRange,
  type SonarwaFileComparison,
  type SonarwaFileMatchRow,
  type SonarwaFileOnlyRow,
  type SonarwaReimbursedApplication,
  type SonarwaReimbursementDesk,
} from './domain';
import { SONARWA_PRODUCTIONS_ENDPOINTS } from './endpoints';
import {
  newId,
  readProductionsStore,
  writeProductionsStore,
} from './mock-store';
import { normalizeContractKey } from './normalize-contract-key';

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

function unwrapData<T>(payload: unknown): T {
  if (payload && typeof payload === 'object' && 'data' in payload) {
    return (payload as { data: T }).data;
  }
  return payload as T;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object'
    ? (value as Record<string, unknown>)
    : {};
}

function asArray(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (value && typeof value === 'object' && Array.isArray((value as { data?: unknown }).data)) {
    return (value as { data: unknown[] }).data;
  }
  return [];
}

async function errorMessage(response: Response, fallback: string): Promise<string> {
  const payload = await readJson(response);
  const row = asRecord(payload);
  const message =
    (typeof row.message === 'string' && row.message) ||
    (typeof row.error === 'string' && row.error) ||
    fallback;
  return message;
}

function mapImport(raw: unknown): SonarwaProductionImport {
  const row = asRecord(raw);
  return {
    id: String(row.id ?? ''),
    module: 'livestock',
    periodYear: Number(row.periodYear) || 0,
    periodMonth: Number(row.periodMonth) || 0,
    sourceFileName: String(row.sourceFileName ?? ''),
    currency: 'RWF',
    vetCommissionAmount: Number(row.vetCommissionAmount) || 0,
    companyCommissionAmount: Number(row.companyCommissionAmount) || 0,
    vatAmount: Number(row.vatAmount) || 0,
    totalAmount: Number(row.totalAmount) || 0,
    fileCommissionPlusVatSum:
      row.fileCommissionPlusVatSum == null
        ? null
        : Number(row.fileCommissionPlusVatSum) || 0,
    contractCount: Number(row.contractCount) || 0,
    dateRangeSource:
      row.dateRangeSource === 'IMPORT_MONTH' || row.dateRangeSource === 'FILE_PROD_DATES'
        ? row.dateRangeSource
        : null,
    dateRangeFrom: row.dateRangeFrom ? String(row.dateRangeFrom) : null,
    dateRangeTo: row.dateRangeTo ? String(row.dateRangeTo) : null,
    status: (String(row.status ?? 'DRAFT').toUpperCase() as SonarwaProductionImport['status']),
    createdAt: String(row.createdAt ?? new Date().toISOString()),
    createdByName: String(row.createdByName || asRecord(row.createdBy).name || 'Finance'),
    postedAt: typeof row.postedAt === 'string' ? row.postedAt : undefined,
    postedByName:
      typeof row.postedByName === 'string' ? row.postedByName : undefined,
    notes: typeof row.notes === 'string' ? row.notes : undefined,
  };
}

function mapDateRange(raw: unknown): SonarwaDateRange {
  const row = asRecord(raw);
  const source = row.source === 'IMPORT_MONTH' ? 'IMPORT_MONTH' : 'FILE_PROD_DATES';
  return {
    source,
    from: String(row.from ?? ''),
    to: String(row.to ?? ''),
    periodYear: row.periodYear == null ? null : Number(row.periodYear) || null,
    periodMonth: row.periodMonth == null ? null : Number(row.periodMonth) || null,
    fileProdDateMin: row.fileProdDateMin ? String(row.fileProdDateMin) : null,
    fileProdDateMax: row.fileProdDateMax ? String(row.fileProdDateMax) : null,
    summary: String(row.summary ?? ''),
    nameMatchPercent: Number(row.nameMatchPercent) || 90,
  };
}

function mapFileMatch(raw: unknown): SonarwaFileMatchRow {
  const row = asRecord(raw);
  return {
    contractKey: String(row.contractKey ?? ''),
    contractRaw: String(row.contractRaw ?? ''),
    fileClientName: row.fileClientName ? String(row.fileClientName) : null,
    applicationClientName: row.applicationClientName ? String(row.applicationClientName) : null,
    nameScore: Number(row.nameScore) || 0,
    prodDate: row.prodDate ? String(row.prodDate) : null,
    applicationProdDate: row.applicationProdDate ? String(row.applicationProdDate) : null,
    sonarwaAmount: Number(row.sonarwaAmount) || 0,
    vetCommission: Number(row.vetCommission) || 0,
    companyCommission: Number(row.companyCommission) || 0,
    applicationVetCommission: Number(row.applicationVetCommission) || 0,
    applicationCompanyCommission: Number(row.applicationCompanyCommission) || 0,
    applicationId: String(row.applicationId ?? ''),
    applicationSource: String(row.applicationSource ?? ''),
    batchId: row.batchId ? String(row.batchId) : null,
    batchNumber: row.batchNumber ? String(row.batchNumber) : null,
    batchStatus: row.batchStatus ? String(row.batchStatus) : null,
    vetName: row.vetName ? String(row.vetName) : null,
  };
}

function mapFileOnly(raw: unknown): SonarwaFileOnlyRow {
  const row = asRecord(raw);
  const reason = row.unmatchedReason;
  return {
    rowIndex: Number(row.rowIndex) || 0,
    contractKey: String(row.contractKey ?? ''),
    contractRaw: String(row.contractRaw ?? ''),
    clientName: row.clientName ? String(row.clientName) : null,
    prodDate: row.prodDate ? String(row.prodDate) : null,
    unmatchedReason:
      reason === 'NAME' || reason === 'MISSING_CONTRACT' ? reason : 'NOT_IN_SYSTEM',
    sonarwaAmount: Number(row.sonarwaAmount) || 0,
    vetCommission: Number(row.vetCommission) || 0,
    companyCommission: Number(row.companyCommission) || 0,
  };
}

function mapApplicationOnly(raw: unknown): SonarwaApplicationOnlyRow {
  const row = asRecord(raw);
  return {
    id: String(row.id ?? ''),
    contractKey: row.contractKey ? String(row.contractKey) : null,
    contract: row.contract ? String(row.contract) : null,
    clientName: row.clientName ? String(row.clientName) : null,
    prodDate: row.prodDate ? String(row.prodDate) : null,
    vetCommission: Number(row.vetCommission) || 0,
    companyCommission: Number(row.companyCommission) || 0,
    applicationSource: String(row.applicationSource ?? ''),
    batchId: row.batchId ? String(row.batchId) : null,
    batchNumber: row.batchNumber ? String(row.batchNumber) : null,
    batchStatus: row.batchStatus ? String(row.batchStatus) : null,
    vetName: row.vetName ? String(row.vetName) : null,
  };
}

function mapComparison(payload: unknown): SonarwaFileComparison {
  const row = asRecord(unwrapData<unknown>(payload));
  const imported = asRecord(row.import);
  const counts = asRecord(row.counts);
  return {
    importId: String(imported.id ?? ''),
    sourceFileName: String(imported.sourceFileName ?? ''),
    warnings: Array.isArray(row.warnings) ? row.warnings.map((item) => String(item)) : [],
    dateRange: mapDateRange(row.dateRange),
    counts: {
      matches: Number(counts.matches) || 0,
      fileOnly: Number(counts.fileOnly) || 0,
      applicationsOnly: Number(counts.applicationsOnly) || 0,
    },
    truncated: Boolean(row.truncated),
    matches: asArray(row.matches).map(mapFileMatch),
    fileOnly: asArray(row.fileOnly).map(mapFileOnly),
    applicationsOnly: asArray(row.applicationsOnly).map(mapApplicationOnly),
  };
}

function mapReimbursed(raw: unknown): SonarwaReimbursedApplication {
  const row = asRecord(raw);
  return {
    id: String(row.id ?? ''),
    applicationSource: String(row.applicationSource ?? ''),
    clientName: row.clientName ? String(row.clientName) : null,
    contract: row.contract ? String(row.contract) : null,
    contractKey: String(row.contractKey ?? ''),
    prodDate: row.prodDate ? String(row.prodDate) : null,
    vetName: row.vetName ? String(row.vetName) : null,
    vetCommission: Number(row.vetCommission) || 0,
    companyCommission: Number(row.companyCommission) || 0,
    batchId: row.batchId ? String(row.batchId) : null,
    batchNumber: row.batchNumber ? String(row.batchNumber) : null,
    batchStatus: row.batchStatus ? String(row.batchStatus) : null,
    reimbursedAt: row.reimbursedAt ? String(row.reimbursedAt) : null,
    reimbursementReference: row.reimbursementReference ? String(row.reimbursementReference) : null,
  };
}

function mapAwaiting(raw: unknown): SonarwaAwaitingBatch {
  const row = asRecord(raw);
  return {
    id: String(row.id ?? ''),
    batchNumber: String(row.batchNumber ?? ''),
    payeeName: row.payeeName ? String(row.payeeName) : null,
    lineCount: Number(row.lineCount) || 0,
    vetCommission: Number(row.vetCommission) || 0,
    companyCommission: Number(row.companyCommission) || 0,
    exportReference: row.exportReference ? String(row.exportReference) : null,
    awaitingSince: row.awaitingSince ? String(row.awaitingSince) : null,
  };
}

function mapContract(raw: unknown): SonarwaProductionContract {
  const row = asRecord(raw);
  const contractRaw = String(row.contractRaw ?? row.contract ?? '');
  return {
    id: String(row.id ?? ''),
    importId: String(row.importId ?? ''),
    periodYear: Number(row.periodYear) || 0,
    periodMonth: Number(row.periodMonth) || 0,
    rowIndex: Number(row.rowIndex) || 0,
    transactionDate: String(row.transactionDate ?? ''),
    branch: String(row.branch ?? ''),
    contractRaw,
    contractKey:
      String(row.contractKey ?? '') || normalizeContractKey(contractRaw),
    isRenewal: Boolean(row.isRenewal),
    classe: String(row.classe ?? ''),
    clientName: String(row.clientName ?? ''),
    clientNo: String(row.clientNo ?? ''),
    rateOthers: Number(row.rateOthers) || 0,
    netPremium: Number(row.netPremium) || 0,
    vat: Number(row.vat) || 0,
    commissionDue: Number(row.commissionDue) || 0,
    commissionPlusVat: Number(row.commissionPlusVat) || 0,
    totPremium: Number(row.totPremium) || 0,
  };
}

function monthMatches(
  rawDate: string | undefined,
  year: number,
  month: number,
): boolean {
  const date = parseClaimFormDate(rawDate);
  if (!date) return false;
  return date.getFullYear() === year && date.getMonth() + 1 === month;
}

export function useSonarwaProductionsApi() {
  const { apiFetch } = useApiClient();

  const listImports = useCallback(
    async (params?: {
      periodYear?: number;
      periodMonth?: number;
      status?: string;
    }): Promise<SonarwaProductionImport[]> => {
      const response = await apiFetch(
        SONARWA_PRODUCTIONS_ENDPOINTS.listImports(params),
      );
      if (response.ok) {
        return asArray(await readJson(response)).map(mapImport);
      }
      if (response.status !== 404) {
        throw new Error(await errorMessage(response, 'Failed to list imports'));
      }
      const store = readProductionsStore();
      return store.imports
        .filter((row) => {
          if (params?.periodYear && row.periodYear !== params.periodYear) {
            return false;
          }
          if (params?.periodMonth && row.periodMonth !== params.periodMonth) {
            return false;
          }
          if (params?.status && row.status !== params.status) return false;
          return true;
        })
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    },
    [apiFetch],
  );

  const getImport = useCallback(
    async (
      id: string,
    ): Promise<{
      import: SonarwaProductionImport;
      contracts: SonarwaProductionContract[];
    } | null> => {
      const response = await apiFetch(SONARWA_PRODUCTIONS_ENDPOINTS.getImport(id));
      if (response.ok) {
        const data = unwrapData<unknown>(await readJson(response));
        const row = asRecord(data);
        return {
          import: mapImport(row.import ?? data),
          contracts: asArray(row.contracts).map(mapContract),
        };
      }
      if (response.status !== 404) {
        throw new Error(await errorMessage(response, 'Failed to load import'));
      }
      const store = readProductionsStore();
      const found = store.imports.find((row) => row.id === id);
      if (!found) return null;
      return {
        import: found,
        contracts: store.contracts.filter((c) => c.importId === id),
      };
    },
    [apiFetch],
  );

  const createImport = useCallback(
    async (
      input: CreateSonarwaProductionImportInput,
    ): Promise<SonarwaProductionImport> => {
      assertImportAmountsConsistent(input);
      if (!input.contracts.length) {
        throw new Error('Import needs at least one contract row');
      }

      const response = await apiFetch(
        SONARWA_PRODUCTIONS_ENDPOINTS.createImport(),
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            module: input.module ?? 'livestock',
            periodYear: input.periodYear,
            periodMonth: input.periodMonth,
            sourceFileName: input.sourceFileName,
            vetCommissionAmount: input.vetCommissionAmount,
            companyCommissionAmount: input.companyCommissionAmount,
            vatAmount: input.vatAmount,
            totalAmount: input.totalAmount,
            fileCommissionPlusVatSum: input.fileCommissionPlusVatSum,
            notes: input.notes,
            contracts: input.contracts,
          }),
        },
      );
      if (response.ok) {
        return mapImport(unwrapData<unknown>(await readJson(response)));
      }
      if (response.status !== 404) {
        throw new Error(await errorMessage(response, 'Failed to create import'));
      }

      const store = readProductionsStore();
      const id = newId('spi');
      const createdAt = new Date().toISOString();
      const record: SonarwaProductionImport = {
        id,
        module: 'livestock',
        periodYear: input.periodYear,
        periodMonth: input.periodMonth,
        sourceFileName: input.sourceFileName,
        currency: 'RWF',
        vetCommissionAmount: input.vetCommissionAmount,
        companyCommissionAmount: input.companyCommissionAmount,
        vatAmount: input.vatAmount,
        totalAmount: input.totalAmount,
        fileCommissionPlusVatSum: input.fileCommissionPlusVatSum,
        contractCount: input.contracts.length,
        status: 'DRAFT',
        createdAt,
        createdByName: input.createdByName?.trim() || 'Finance',
        notes: input.notes,
      };
      const contracts: SonarwaProductionContract[] = input.contracts.map(
        (row, index) => ({
          ...row,
          id: newId('spc'),
          importId: id,
          periodYear: input.periodYear,
          periodMonth: input.periodMonth,
          rowIndex: row.rowIndex ?? index,
        }),
      );
      store.imports.unshift(record);
      store.contracts.push(...contracts);
      writeProductionsStore(store);
      return record;
    },
    [apiFetch],
  );

  const postImport = useCallback(
    async (id: string, postedByName?: string): Promise<SonarwaProductionImport> => {
      const response = await apiFetch(
        SONARWA_PRODUCTIONS_ENDPOINTS.postImport(id),
        { method: 'POST' },
      );
      if (response.ok) {
        return mapImport(unwrapData<unknown>(await readJson(response)));
      }
      if (response.status !== 404) {
        throw new Error(await errorMessage(response, 'Failed to post import'));
      }
      const store = readProductionsStore();
      const index = store.imports.findIndex((row) => row.id === id);
      if (index < 0) throw new Error('Import not found');
      const current = store.imports[index]!;
      if (current.status !== 'DRAFT') {
        throw new Error('Only draft imports can be posted');
      }
      assertImportAmountsConsistent(current);
      const updated: SonarwaProductionImport = {
        ...current,
        status: 'POSTED',
        postedAt: new Date().toISOString(),
        postedByName: postedByName?.trim() || 'Finance',
      };
      store.imports[index] = updated;
      writeProductionsStore(store);
      return updated;
    },
    [apiFetch],
  );

  const listContracts = useCallback(
    async (params: {
      periodYear?: number;
      periodMonth?: number;
      contractKey?: string;
      importId?: string;
    }): Promise<SonarwaProductionContract[]> => {
      const response = await apiFetch(
        SONARWA_PRODUCTIONS_ENDPOINTS.listContracts(params),
      );
      if (response.ok) {
        return asArray(await readJson(response)).map(mapContract);
      }
      if (response.status !== 404) {
        throw new Error(await errorMessage(response, 'Failed to list contracts'));
      }
      const store = readProductionsStore();
      const key = params.contractKey
        ? normalizeContractKey(params.contractKey)
        : '';
      return store.contracts.filter((row) => {
        if (params.importId && row.importId !== params.importId) return false;
        if (params.periodYear && row.periodYear !== params.periodYear) {
          return false;
        }
        if (params.periodMonth && row.periodMonth !== params.periodMonth) {
          return false;
        }
        if (key && row.contractKey !== key) return false;
        return true;
      });
    },
    [apiFetch],
  );

  const estimatePaidToVets = useCallback(
    async (periodYear: number, periodMonth: number): Promise<number> => {
      try {
        const response = await apiFetch(
          EXTERNAL_VET_COMMISSION_ENDPOINTS.listBatches({ status: 'PAID' }),
        );
        if (!response.ok) return 0;
        const summaries = asArray(await readJson(response));
        let paid = 0;
        for (const summary of summaries) {
          const id = String(asRecord(summary).id ?? '');
          if (!id) continue;
          const detailResponse = await apiFetch(
            EXTERNAL_VET_COMMISSION_ENDPOINTS.getBatch(id),
          );
          if (!detailResponse.ok) continue;
          const batch = asRecord(
            unwrapData<unknown>(await readJson(detailResponse)),
          );
          const lines = asArray(batch.lines);
          for (const lineRaw of lines) {
            const line = asRecord(lineRaw);
            if (String(line.lineStatus ?? '').toUpperCase() === 'REJECTED') {
              continue;
            }
            const dateRaw = String(line.prodDate || line.effecDate || '');
            if (!monthMatches(dateRaw, periodYear, periodMonth)) continue;
            paid += Number(line.vetCommission) || 0;
          }
        }
        return paid;
      } catch {
        return 0;
      }
    },
    [apiFetch],
  );

  const getPeriodSummary = useCallback(
    async (
      periodYear: number,
      periodMonth: number,
    ): Promise<SonarwaPeriodSummary> => {
      const response = await apiFetch(
        SONARWA_PRODUCTIONS_ENDPOINTS.periodSummary(periodYear, periodMonth),
      );
      if (response.ok) {
        const row = asRecord(unwrapData<unknown>(await readJson(response)));
        return {
          periodYear,
          periodMonth,
          importCount: Number(row.importCount) || 0,
          contractCount: Number(row.contractCount) || 0,
          importedVetCommission: Number(row.importedVetCommission) || 0,
          importedCompanyCommission: Number(row.importedCompanyCommission) || 0,
          importedVat: Number(row.importedVat) || 0,
          importedTotal: Number(row.importedTotal) || 0,
          paidToVets: Number(row.paidToVets) || 0,
          stillOwedToVets: Number(row.stillOwedToVets) || 0,
        };
      }
      if (response.status !== 404) {
        throw new Error(
          await errorMessage(response, 'Failed to load period summary'),
        );
      }

      const store = readProductionsStore();
      const posted = store.imports.filter(
        (row) =>
          row.status === 'POSTED' &&
          row.periodYear === periodYear &&
          row.periodMonth === periodMonth,
      );
      const importIds = new Set(posted.map((row) => row.id));
      const contractCount = store.contracts.filter((c) =>
        importIds.has(c.importId),
      ).length;
      const importedVetCommission = posted.reduce(
        (sum, row) => sum + row.vetCommissionAmount,
        0,
      );
      const importedCompanyCommission = posted.reduce(
        (sum, row) => sum + row.companyCommissionAmount,
        0,
      );
      const importedVat = posted.reduce((sum, row) => sum + row.vatAmount, 0);
      const importedTotal = posted.reduce((sum, row) => sum + row.totalAmount, 0);
      const paidToVets = await estimatePaidToVets(periodYear, periodMonth);
      return {
        periodYear,
        periodMonth,
        importCount: posted.length,
        contractCount,
        importedVetCommission,
        importedCompanyCommission,
        importedVat,
        importedTotal,
        paidToVets,
        stillOwedToVets: Math.max(0, importedVetCommission - paidToVets),
      };
    },
    [apiFetch, estimatePaidToVets],
  );

  const lookupContracts = useCallback(
    async (contractKeys: string[]): Promise<SonarwaProductionsLookupHit[]> => {
      const keys = [
        ...new Set(
          contractKeys.map((key) => normalizeContractKey(key)).filter(Boolean),
        ),
      ];
      if (!keys.length) return [];

      const response = await apiFetch(
        SONARWA_PRODUCTIONS_ENDPOINTS.lookupContracts(),
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ contractKeys: keys }),
        },
      );
      if (response.ok) {
        return asArray(await readJson(response)).map((raw) => {
          const row = asRecord(raw);
          return {
            contractKey: String(row.contractKey ?? ''),
            periodYear: Number(row.periodYear) || 0,
            periodMonth: Number(row.periodMonth) || 0,
            contractRaw: String(row.contractRaw ?? ''),
            importId: String(row.importId ?? ''),
            transactionDate:
              typeof row.transactionDate === 'string'
                ? row.transactionDate
                : undefined,
          };
        });
      }
      if (response.status !== 404) {
        throw new Error(await errorMessage(response, 'Failed to lookup contracts'));
      }

      const store = readProductionsStore();
      const postedIds = new Set(
        store.imports.filter((row) => row.status === 'POSTED').map((row) => row.id),
      );
      const hits: SonarwaProductionsLookupHit[] = [];
      const seen = new Set<string>();
      for (const contract of store.contracts) {
        if (!postedIds.has(contract.importId)) continue;
        if (!keys.includes(contract.contractKey)) continue;
        const dedupe = `${contract.contractKey}:${contract.periodYear}-${contract.periodMonth}`;
        if (seen.has(dedupe)) continue;
        seen.add(dedupe);
        hits.push({
          contractKey: contract.contractKey,
          periodYear: contract.periodYear,
          periodMonth: contract.periodMonth,
          contractRaw: contract.contractRaw,
          importId: contract.importId,
          transactionDate: contract.transactionDate,
        });
      }
      return hits;
    },
    [apiFetch],
  );

  const getReconciliation = useCallback(
    async (periodYear: number, periodMonth: number): Promise<SonarwaReconciliation> => {
      const response = await apiFetch(
        SONARWA_PRODUCTIONS_ENDPOINTS.reconciliation(periodYear, periodMonth),
      );
      if (!response.ok) {
        throw new Error(await errorMessage(response, 'Failed to compare SONARWA lines'));
      }
      const payload = unwrapData<Record<string, unknown>>(await readJson(response));
      const counts = asRecord(payload.counts);
      const rows = Array.isArray(payload.rows) ? payload.rows : [];
      return {
        periodYear: Number(payload.periodYear) || periodYear,
        periodMonth: Number(payload.periodMonth) || periodMonth,
        counts: {
          matched: Number(counts.matched) || 0,
          unmatched: Number(counts.unmatched) || 0,
          total: Number(counts.total) || rows.length,
        },
        truncated: Boolean(payload.truncated),
        rows: rows.map((raw) => {
          const row = asRecord(raw);
          const match = row.match === 'MATCH' ? 'MATCH' : 'NO_MATCH';
          return {
            match,
            reason:
              row.reason === 'CLIENT_NAME' ||
              row.reason === 'NOT_IN_EZINSURE' ||
              row.reason === 'NOT_IN_SONARWA'
                ? row.reason
                : null,
            contractKey: String(row.contractKey ?? ''),
            contractRaw: String(row.contractRaw ?? ''),
            sonarwaClientName: row.sonarwaClientName ? String(row.sonarwaClientName) : null,
            ezinsureClientName: row.ezinsureClientName ? String(row.ezinsureClientName) : null,
            ezinsureSource: row.ezinsureSource ? String(row.ezinsureSource) : null,
            ezinsureLabel: row.ezinsureLabel ? String(row.ezinsureLabel) : null,
          } satisfies SonarwaReconciliationRow;
        }),
      };
    },
    [apiFetch],
  );

  const scanImport = useCallback(
    async (
      file: File,
      period?: { periodYear: number; periodMonth: number },
    ): Promise<SonarwaFileComparison> => {
      const body = new FormData();
      body.append('file', file);
      if (period) {
        body.append('periodYear', String(period.periodYear));
        body.append('periodMonth', String(period.periodMonth));
      }
      const response = await apiFetch(SONARWA_PRODUCTIONS_ENDPOINTS.scanImport(), {
        method: 'POST',
        body,
      });
      if (!response.ok) {
        throw new Error(await errorMessage(response, 'Failed to scan the SONARWA file'));
      }
      return mapComparison(await readJson(response));
    },
    [apiFetch],
  );

  const getImportMatch = useCallback(
    async (id: string): Promise<SonarwaFileComparison> => {
      const response = await apiFetch(SONARWA_PRODUCTIONS_ENDPOINTS.getImportMatch(id));
      if (!response.ok) {
        throw new Error(await errorMessage(response, 'Failed to compare this import'));
      }
      return mapComparison(await readJson(response));
    },
    [apiFetch],
  );

  const getReimbursements = useCallback(async (): Promise<SonarwaReimbursementDesk> => {
    const response = await apiFetch(SONARWA_PRODUCTIONS_ENDPOINTS.reimbursements());
    if (!response.ok) {
      throw new Error(await errorMessage(response, 'Failed to load reimbursed applications'));
    }
    const row = asRecord(unwrapData<unknown>(await readJson(response)));
    return {
      reimbursedCount: Number(row.reimbursedCount) || 0,
      reimbursedTruncated: Boolean(row.reimbursedTruncated),
      applications: asArray(row.applications).map(mapReimbursed),
      awaiting: asArray(row.awaiting).map(mapAwaiting),
    };
  }, [apiFetch]);

  const markReimbursedBySonarwa = useCallback(
    async (input: {
      batchIds: string[];
      reimbursedAt?: string;
      reimbursementReference: string;
    }): Promise<void> => {
      const response = await apiFetch(
        EXTERNAL_VET_COMMISSION_ENDPOINTS.markReimbursedBySonarwa(),
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            batchIds: input.batchIds,
            ids: input.batchIds,
            reimbursedAt: input.reimbursedAt,
            reimbursementReference: input.reimbursementReference,
          }),
        },
      );
      if (!response.ok) {
        throw new Error(await errorMessage(response, 'Failed to mark reimbursed by SONARWA'));
      }
    },
    [apiFetch],
  );

  return useMemo(
    () => ({
      listImports,
      getImport,
      createImport,
      postImport,
      listContracts,
      getPeriodSummary,
      lookupContracts,
      getReconciliation,
      scanImport,
      getImportMatch,
      getReimbursements,
      markReimbursedBySonarwa,
    }),
    [
      listImports,
      getImport,
      createImport,
      postImport,
      listContracts,
      getPeriodSummary,
      lookupContracts,
      getReconciliation,
      scanImport,
      getImportMatch,
      getReimbursements,
      markReimbursedBySonarwa,
    ],
  );
}
