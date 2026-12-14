export type SonarwaProductionModule = 'livestock';

export const SONARWA_PRODUCTION_IMPORT_STATUSES = [
  'DRAFT',
  'POSTED',
  'VOID',
] as const;

export type SonarwaProductionImportStatus =
  (typeof SONARWA_PRODUCTION_IMPORT_STATUSES)[number];

export type SonarwaProductionImport = {
  id: string;
  module: SonarwaProductionModule;
  periodYear: number;
  periodMonth: number;
  sourceFileName: string;
  currency: 'RWF';
  vetCommissionAmount: number;
  companyCommissionAmount: number;
  vatAmount: number;
  totalAmount: number;
  /** Sum of row commission+VAT when the file had a usable total; else null. */
  fileCommissionPlusVatSum: number | null;
  contractCount: number;
  /** How the application window was chosen. Absent on imports saved before scanning. */
  dateRangeSource?: 'IMPORT_MONTH' | 'FILE_PROD_DATES' | null;
  dateRangeFrom?: string | null;
  dateRangeTo?: string | null;
  status: SonarwaProductionImportStatus;
  createdAt: string;
  createdByName: string;
  postedAt?: string;
  postedByName?: string;
  notes?: string;
};

export type SonarwaProductionContract = {
  id: string;
  importId: string;
  periodYear: number;
  periodMonth: number;
  rowIndex: number;
  transactionDate: string;
  branch: string;
  contractRaw: string;
  contractKey: string;
  isRenewal: boolean;
  classe: string;
  clientName: string;
  clientNo: string;
  rateOthers: number;
  netPremium: number;
  vat: number;
  commissionDue: number;
  commissionPlusVat: number;
  totPremium: number;
};

export type SonarwaPeriodSummary = {
  periodYear: number;
  periodMonth: number;
  importCount: number;
  contractCount: number;
  importedVetCommission: number;
  importedCompanyCommission: number;
  importedVat: number;
  importedTotal: number;
  paidToVets: number;
  stillOwedToVets: number;
};

export type CreateSonarwaProductionImportInput = {
  module?: SonarwaProductionModule;
  periodYear: number;
  periodMonth: number;
  sourceFileName: string;
  vetCommissionAmount: number;
  companyCommissionAmount: number;
  vatAmount: number;
  totalAmount: number;
  fileCommissionPlusVatSum: number | null;
  contracts: Omit<
    SonarwaProductionContract,
    'id' | 'importId' | 'periodYear' | 'periodMonth'
  >[];
  notes?: string;
  createdByName?: string;
};

export type SonarwaProductionsLookupHit = {
  contractKey: string;
  periodYear: number;
  periodMonth: number;
  contractRaw: string;
  importId: string;
  transactionDate?: string;
};

export function periodLabel(year: number, month: number): string {
  const date = new Date(year, month - 1, 1);
  return date.toLocaleString(undefined, { month: 'long', year: 'numeric' });
}

export type SonarwaMatch = 'MATCH' | 'NO_MATCH';

export type SonarwaReconciliationRow = {
  match: SonarwaMatch;
  reason: 'CLIENT_NAME' | 'NOT_IN_EZINSURE' | 'NOT_IN_SONARWA' | null;
  contractKey: string;
  contractRaw: string;
  sonarwaClientName: string | null;
  ezinsureClientName: string | null;
  ezinsureSource: string | null;
  ezinsureLabel: string | null;
};

export type SonarwaReconciliation = {
  periodYear: number;
  periodMonth: number;
  counts: { matched: number; unmatched: number; total: number };
  truncated: boolean;
  rows: SonarwaReconciliationRow[];
};

export type SonarwaDateRange = {
  source: 'IMPORT_MONTH' | 'FILE_PROD_DATES';
  from: string;
  to: string;
  periodYear: number | null;
  periodMonth: number | null;
  fileProdDateMin: string | null;
  fileProdDateMax: string | null;
  summary: string;
  nameMatchPercent: number;
};

export type SonarwaFileMatchRow = {
  contractKey: string;
  contractRaw: string;
  fileClientName: string | null;
  applicationClientName: string | null;
  nameScore: number;
  prodDate: string | null;
  applicationProdDate: string | null;
  sonarwaAmount: number;
  vetCommission: number;
  companyCommission: number;
  applicationVetCommission: number;
  applicationCompanyCommission: number;
  applicationId: string;
  applicationSource: string;
  batchId: string | null;
  batchNumber: string | null;
  batchStatus: string | null;
  vetName: string | null;
};

export type SonarwaFileOnlyRow = {
  rowIndex: number;
  contractKey: string;
  contractRaw: string;
  clientName: string | null;
  prodDate: string | null;
  unmatchedReason: 'NAME' | 'NOT_IN_SYSTEM' | 'MISSING_CONTRACT';
  sonarwaAmount: number;
  vetCommission: number;
  companyCommission: number;
};

export type SonarwaApplicationOnlyRow = {
  id: string;
  contractKey: string | null;
  contract: string | null;
  clientName: string | null;
  prodDate: string | null;
  vetCommission: number;
  companyCommission: number;
  applicationSource: string;
  batchId: string | null;
  batchNumber: string | null;
  batchStatus: string | null;
  vetName: string | null;
};

export type SonarwaFileComparison = {
  importId: string;
  sourceFileName: string;
  warnings: string[];
  dateRange: SonarwaDateRange;
  counts: { matches: number; fileOnly: number; applicationsOnly: number };
  truncated: boolean;
  matches: SonarwaFileMatchRow[];
  fileOnly: SonarwaFileOnlyRow[];
  applicationsOnly: SonarwaApplicationOnlyRow[];
};

export type SonarwaReimbursedApplication = {
  id: string;
  applicationSource: string;
  clientName: string | null;
  contract: string | null;
  contractKey: string;
  prodDate: string | null;
  vetName: string | null;
  vetCommission: number;
  companyCommission: number;
  batchId: string | null;
  batchNumber: string | null;
  batchStatus: string | null;
  reimbursedAt: string | null;
  reimbursementReference: string | null;
};

export type SonarwaAwaitingBatch = {
  id: string;
  batchNumber: string;
  payeeName: string | null;
  lineCount: number;
  vetCommission: number;
  companyCommission: number;
  exportReference: string | null;
  awaitingSince: string | null;
};

export type SonarwaReimbursementDesk = {
  reimbursedCount: number;
  reimbursedTruncated: boolean;
  applications: SonarwaReimbursedApplication[];
  awaiting: SonarwaAwaitingBatch[];
};

export function assertImportAmountsConsistent(input: {
  vetCommissionAmount: number;
  companyCommissionAmount: number;
  vatAmount: number;
  totalAmount: number;
  fileCommissionPlusVatSum: number | null;
}): void {
  const parts =
    input.vetCommissionAmount +
    input.companyCommissionAmount +
    input.vatAmount;
  if (Math.round(parts) !== Math.round(input.totalAmount)) {
    throw new Error(
      `Entered total (${input.totalAmount.toLocaleString('en-US')} RWF) must equal vet + company + VAT (${parts.toLocaleString('en-US')} RWF).`,
    );
  }
  if (
    input.fileCommissionPlusVatSum != null &&
    Math.round(input.fileCommissionPlusVatSum) !== Math.round(input.totalAmount)
  ) {
    throw new Error(
      `Entered total must match the file commission+VAT sum (${input.fileCommissionPlusVatSum.toLocaleString('en-US')} RWF).`,
    );
  }
}
