'use client';

import { useCallback, useMemo } from 'react';
import { useApiClient } from '@/utils/apiClient';
import { EXTERNAL_VET_COMMISSION_ENDPOINTS } from '@/features/external-vet-commissions/endpoints';
import { newIdempotencyKey } from '@/features/finance-ledger/ui/idempotency';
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
      typeof row.postedByName === 'string'
        ? row.postedByName
        : typeof asRecord(row.postedBy).name === 'string'
          ? String(asRecord(row.postedBy).name)
          : undefined,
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

function mutationHeaders(
  extra?: Record<string, string>,
): Record<string, string> {
  return {
    'Idempotency-Key': newIdempotencyKey(),
    ...extra,
  };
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
      if (!response.ok) {
        throw new Error(await errorMessage(response, 'Failed to list imports'));
      }
      return asArray(await readJson(response)).map(mapImport);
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
      if (response.status === 404) return null;
      if (!response.ok) {
        throw new Error(await errorMessage(response, 'Failed to load import'));
      }
      const data = unwrapData<unknown>(await readJson(response));
      const row = asRecord(data);
      return {
        import: mapImport(row.import ?? data),
        contracts: asArray(row.contracts).map(mapContract),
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
          headers: mutationHeaders({ 'Content-Type': 'application/json' }),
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
      if (!response.ok) {
        throw new Error(await errorMessage(response, 'Failed to create import'));
      }
      return mapImport(unwrapData<unknown>(await readJson(response)));
    },
    [apiFetch],
  );

  const postImport = useCallback(
    async (id: string, _postedByName?: string): Promise<SonarwaProductionImport> => {
      const response = await apiFetch(
        SONARWA_PRODUCTIONS_ENDPOINTS.postImport(id),
        { method: 'POST', headers: mutationHeaders() },
      );
      if (!response.ok) {
        throw new Error(await errorMessage(response, 'Failed to post import'));
      }
      return mapImport(unwrapData<unknown>(await readJson(response)));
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
      if (!response.ok) {
        throw new Error(await errorMessage(response, 'Failed to list contracts'));
      }
      return asArray(await readJson(response)).map(mapContract);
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
      if (!response.ok) {
        throw new Error(
          await errorMessage(response, 'Failed to load period summary'),
        );
      }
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
    },
    [apiFetch],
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
          headers: mutationHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ contractKeys: keys }),
        },
      );
      if (!response.ok) {
        throw new Error(await errorMessage(response, 'Failed to lookup contracts'));
      }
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
        headers: mutationHeaders(),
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
          headers: mutationHeaders({ 'Content-Type': 'application/json' }),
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
