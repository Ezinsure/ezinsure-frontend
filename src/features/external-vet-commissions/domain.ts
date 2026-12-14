/**
 * External vet commission tracking — isolated from LivestockApplication.
 * Document column labels (UI) map to camelCase API fields below.
 */

import { formatMoney } from '@/utils/money';

export const EXTERNAL_VET_COMMISSION_STATUSES = [
  'DRAFT',
  'PENDING_SONARWA_REVIEW',
  'PENDING_ADMIN_REVIEW',
  'READY_TO_BE_PAID',
  'PAYMENT_INITIATED',
  'PAID',
  'AWAITING_SONARWA_REIMBURSEMENT',
  'REIMBURSED_BY_SONARWA',
  'REJECTED',
] as const;

export type ExternalVetCommissionStatus =
  (typeof EXTERNAL_VET_COMMISSION_STATUSES)[number];

/** Post-payout statuses used on the finance Lines (SONARWA reclaim) workspace. */
export const EXTERNAL_VET_REIMBURSEMENT_STATUSES = [
  'PAID',
  'AWAITING_SONARWA_REIMBURSEMENT',
  'REIMBURSED_BY_SONARWA',
] as const;

export type ExternalVetReimbursementStatus =
  (typeof EXTERNAL_VET_REIMBURSEMENT_STATUSES)[number];

/**
 * Statuses available on the Lines tab (payment validation + reclaim).
 * Includes Initiated so finance can verify sheets before marking paid,
 * and Rejected so finance can confirm a batch reject without leaving Lines.
 */
export const EXTERNAL_VET_LINES_WORKSPACE_STATUSES = [
  'READY_TO_BE_PAID',
  'PAYMENT_INITIATED',
  'PAID',
  'AWAITING_SONARWA_REIMBURSEMENT',
  'REIMBURSED_BY_SONARWA',
  'REJECTED',
] as const;

export type ExternalVetLinesWorkspaceStatus =
  (typeof EXTERNAL_VET_LINES_WORKSPACE_STATUSES)[number];

/**
 * Finance may reject a batch from Lines unless payout / reclaim has started.
 * Blocked: Paid, Awaiting SONARWA reimbursement, Reimbursed (and already Rejected).
 */
const FINANCE_REJECT_BLOCKED_STATUSES: ReadonlySet<ExternalVetCommissionStatus> =
  new Set([
    'PAID',
    'AWAITING_SONARWA_REIMBURSEMENT',
    'REIMBURSED_BY_SONARWA',
    'REJECTED',
  ]);

export function canFinanceRejectBatchStatus(
  status: ExternalVetCommissionStatus,
): boolean {
  return !FINANCE_REJECT_BLOCKED_STATUSES.has(status);
}

export type ExternalVetsHubTab =
  | 'overview'
  | 'applications'
  | 'sonarwa-review'
  | 'admin-review'
  | 'payments'
  | 'initiated'
  | 'lines'
  | 'history';

export type ExternalVetsViewRole =
  | 'admin'
  | 'super_admin'
  | 'finance'
  | 'sonarwa'
  | 'vet';

/** Product label used across portals (replaces “External Vets” / “Commission Claims”). */
export const COMMISSION_REQUESTS_PRODUCT_NAME = 'Commission Requests';

export const COMMISSION_REQUESTS_PRODUCT_SUBTITLE =
  'Vet commission request batches, line review, payout, and SONARWA reclaim.';

/** @deprecated Use COMMISSION_REQUESTS_PRODUCT_NAME */
export const COMMISSION_CLAIMS_PRODUCT_NAME = COMMISSION_REQUESTS_PRODUCT_NAME;

/** @deprecated Use COMMISSION_REQUESTS_PRODUCT_SUBTITLE */
export const COMMISSION_CLAIMS_PRODUCT_SUBTITLE =
  COMMISSION_REQUESTS_PRODUCT_SUBTITLE;

/** Registry payee — not a login user. */
export type ExternalVet = {
  id: string;
  name: string;
  phoneNumber: string;
  district?: string;
  sector?: string;
  /** Optional when a phone / MoMo number is provided. */
  bankName?: string;
  bankAccountNumber?: string;
  linkedUserId?: string;
  createdById: string;
  createdAt: string;
  updatedAt: string;
};

/** Frozen payout snapshot on the batch at submit / review time. */
export type ExternalVetPayeeSnapshot = {
  name: string;
  phoneNumber: string;
  district: string;
  sector: string;
  /** Date the vet requested commission (claim-form section 1). */
  commissionRequestDate: string;
  /** Optional when phone / MoMo is provided. */
  bankName?: string;
  bankAccountNumber?: string;
};

/** Fixed VAT rate applied to total commission for SONARWA reclaim billing. */
export const SONARWA_VAT_RATE = 0.18;

/** Vet + company commission claimed on a line (usual case ≈ 13.5% of net). */
export function calcTotalCommission(
  vetCommission: number,
  companyCommission: number,
): number {
  return Math.round((vetCommission || 0) + (companyCommission || 0));
}

export function calcVatOnTotalCommission(totalCommission: number): number {
  return Math.round((totalCommission || 0) * SONARWA_VAT_RATE);
}

/** Amount to bill SONARWA = total commission + VAT. */
export function calcBillableToSonarwa(totalCommission: number): number {
  return totalCommission + calcVatOnTotalCommission(totalCommission);
}

export type ReclaimMoneyBreakdown = {
  totalVetCommission: number;
  totalCompanyCommission: number;
  totalCommission: number;
  vat: number;
  billableToSonarwa: number;
};

export function calcReclaimBreakdown(
  vetCommission: number,
  companyCommission: number,
): ReclaimMoneyBreakdown {
  const totalCommission = calcTotalCommission(vetCommission, companyCommission);
  const vat = calcVatOnTotalCommission(totalCommission);
  return {
    totalVetCommission: Math.round(vetCommission || 0),
    totalCompanyCommission: Math.round(companyCommission || 0),
    totalCommission,
    vat,
    billableToSonarwa: totalCommission + vat,
  };
}

/**
 * One row of section 2 of the commission claim form. Column headers arrive in
 * Kinyarwanda or English and are normalised on upload — see
 * `commission-sheet-schema.ts` for the accepted spellings.
 *
 * companyCommission is NOT in the sheet — computed from netPremium × rate.
 */
/** Per-line decision status (independent of batch process status). */
export const EXTERNAL_VET_LINE_STATUSES = [
  'PENDING_REVIEW',
  'APPROVED',
  'REJECTED',
] as const;

export type ExternalVetLineStatus = (typeof EXTERNAL_VET_LINE_STATUSES)[number];

export const EXTERNAL_VET_LINE_STATUS_LABELS: Record<
  ExternalVetLineStatus,
  string
> = {
  PENDING_REVIEW: 'Pending review',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
};

/** Review gate that produced a line decision. */
export const EXTERNAL_VET_REVIEW_STAGES = [
  'SONARWA',
  'ADMIN',
  'FINANCE',
] as const;

export type ExternalVetReviewStage = (typeof EXTERNAL_VET_REVIEW_STAGES)[number];

export const EXTERNAL_VET_REVIEW_STAGE_LABELS: Record<
  ExternalVetReviewStage,
  string
> = {
  SONARWA: 'SONARWA',
  ADMIN: 'Admin',
  FINANCE: 'Finance',
};

/** Append-only audit entry for a line approve/reject decision. */
export type ExternalVetLineReviewEvent = {
  id: string;
  actorId?: string;
  actorName: string;
  actorRole?: string;
  stage: ExternalVetReviewStage;
  decision: 'APPROVED' | 'REJECTED';
  reason?: string;
  at: string;
};

/** Line-status filter used before Excel/PDF export. */
export type ExportLineIncludeFilter =
  | 'ALL'
  | 'APPROVED'
  | 'REJECTED'
  | 'PENDING_REVIEW';

export const EXPORT_LINE_INCLUDE_OPTIONS: {
  value: ExportLineIncludeFilter;
  label: string;
  description: string;
}[] = [
  {
    value: 'ALL',
    label: 'All lines',
    description: 'Include every insured animal in this export',
  },
  {
    value: 'APPROVED',
    label: 'Approved only',
    description: 'Payable / reclaim-eligible lines',
  },
  {
    value: 'REJECTED',
    label: 'Rejected only',
    description: 'Lines excluded from payout',
  },
  {
    value: 'PENDING_REVIEW',
    label: 'Pending review',
    description: 'Lines still awaiting a decision',
  },
];

export function filterLinesByIncludeStatus<T extends { lineStatus: ExternalVetLineStatus }>(
  lines: T[],
  include: ExportLineIncludeFilter,
): T[] {
  if (include === 'ALL') return lines;
  return lines.filter((line) => line.lineStatus === include);
}

/**
 * Chip / contract verification in SONARWA (orthogonal to approve/reject).
 * Batch cannot advance while any non-rejected line stays UNVERIFIED /
 * NOT_FOUND / FRAUD_SUSPECT — only VERIFIED_IN_SONARWA clears the gate.
 */
export const LINE_VERIFICATION_STATUSES = [
  'UNVERIFIED',
  'VERIFIED_IN_SONARWA',
  'NOT_FOUND',
  'FRAUD_SUSPECT',
] as const;

export type LineVerificationStatus =
  (typeof LINE_VERIFICATION_STATUSES)[number];

export const LINE_VERIFICATION_STATUS_LABELS: Record<
  LineVerificationStatus,
  string
> = {
  UNVERIFIED: 'Unverified',
  VERIFIED_IN_SONARWA: 'Verified in SONARWA',
  NOT_FOUND: 'Not found',
  FRAUD_SUSPECT: 'Fraud suspect',
};

export type ExternalVetCommissionLine = {
  id: string;
  /** Display-only row counter; the sheet's "N°" column is never sent to the API. */
  sn: number;
  microchipNumber: string;
  prodDate: string;
  branch: string;
  effecDate: string;
  expiryDate: string;
  contract: string;
  typeLivestock: string;
  clientId: string;
  clientName: string;
  clientDistrict: string;
  clientSector: string;
  sumInsured: number;
  netPremium: number;
  /** Agent/vet commission claimed on this contract. */
  vetCommission: number;
  /** netPremium × (companyCommissionPercent / 100). */
  companyCommission: number;
  /** Line-level review status (defaults to pending until backend ships). */
  lineStatus: ExternalVetLineStatus;
  /** Append-only decisions from SONARWA / admin / finance. */
  reviewEvents: ExternalVetLineReviewEvent[];
  /** External chip/contract verification — defaults to UNVERIFIED on submit. */
  verificationStatus: LineVerificationStatus;
  verifiedAt?: string;
  verifiedByName?: string;
  verificationNote?: string;
  /** Legacy SONARWA export columns; absent from the current claim form. */
  agent?: string;
  userName?: string;
};

/** Default company commission rate (% of net premium). */
/** Local fallback when org settings API is unavailable (see org-commission-settings). */
export const DEFAULT_COMPANY_COMMISSION_PERCENT = 3.5;

/**
 * Resolve a company commission % that is always finite and in [0, 100].
 * First finite in-range candidate wins; otherwise DEFAULT_COMPANY_COMMISSION_PERCENT.
 */
export function resolveCompanyCommissionPercent(
  ...candidates: Array<number | null | undefined>
): number {
  for (const candidate of candidates) {
    const n = Number(candidate);
    if (Number.isFinite(n) && n >= 0 && n <= 100) return n;
  }
  return DEFAULT_COMPANY_COMMISSION_PERCENT;
}

export function calcCompanyCommission(
  netPremium: number,
  percent: number,
): number {
  if (!Number.isFinite(netPremium) || !Number.isFinite(percent)) return 0;
  return Math.round(netPremium * (percent / 100));
}

export type ExternalVetCommissionBatch = {
  id: string;
  batchNumber: string;
  status: ExternalVetCommissionStatus;
  externalVetId: string;
  payee: ExternalVetPayeeSnapshot;
  periodLabel?: string;
  sourceFileName: string;
  /**
   * Stored claim-form workbook so admin/finance can re-open the original upload.
   * Prefer `sourceDocumentUrl`; `sourceDocument` is accepted as an alias.
   */
  sourceDocumentUrl?: string;
  sourceDocumentName?: string;
  /** % of net premium used to compute companyCommission (e.g. 3.5). */
  companyCommissionPercent: number;
  /** Sum of line vetCommission. */
  totalVetCommission: number;
  /** Sum of line companyCommission. */
  totalCompanyCommission: number;
  /**
   * Primary payout total sent/returned by API.
   * Prefer totalCompanyCommission when both exist; maps legacy totalCommission.
   */
  totalCommission: number;
  lineCount: number;
  lines: ExternalVetCommissionLine[];
  createdById: string;
  createdByName: string;
  createdAt: string;
  reviewedById?: string;
  reviewedByName?: string;
  reviewedAt?: string;
  reviewNote?: string;
  paymentInitiatedAt?: string;
  paidAt?: string;
  paidById?: string;
  paidByName?: string;
  /** When finance prepared the SONARWA reclaim file. */
  awaitingSonarwaReimbursementAt?: string;
  exportReference?: string;
  /** When SONARWA reimbursed Solektra. */
  reimbursedBySonarwaAt?: string;
  reimbursementReference?: string;
  /** Set when an in-review batch is withdrawn back to DRAFT. */
  withdrawnAt?: string;
  withdrawnById?: string;
  withdrawnByName?: string;
  withdrawReason?: string;
};

/**
 * Flat commission line with batch context for the Lines / reclaim workspace.
 * Line review status is independent of batch process status.
 */
export type ExternalVetCommissionLineListItem = ExternalVetCommissionLine & {
  batchId: string;
  batchNumber: string;
  batchStatus: ExternalVetCommissionStatus;
  externalVetId: string;
  payee: ExternalVetPayeeSnapshot;
  periodLabel?: string;
  batchCreatedAt: string;
  paidAt?: string;
  /** SONARWA remittance / bank transaction id from the parent batch when reimbursed. */
  reimbursementReference?: string;
};

export type ExternalVetCommissionLinesSummary = {
  lineCount: number;
  batchCount: number;
  vetCount: number;
  totalVetCommission: number;
  totalCompanyCommission: number;
  /** vet + company */
  totalCommission: number;
  /** 18% of totalCommission */
  vat: number;
  /** totalCommission + VAT — amount billed to SONARWA */
  billableToSonarwa: number;
};

export type ExternalVetCommissionLinesResult = {
  lines: ExternalVetCommissionLineListItem[];
  summary: ExternalVetCommissionLinesSummary;
};

export type MarkAwaitingSonarwaReimbursementInput = {
  batchIds: string[];
  exportReference?: string;
};

export type MarkReimbursedBySonarwaInput = {
  batchIds: string[];
  reimbursedAt?: string;
  reimbursementReference?: string;
};

/** List row without full line payload. */
export type ExternalVetCommissionBatchSummary = Omit<
  ExternalVetCommissionBatch,
  'lines'
>;

export type ExternalVetPerformanceRow = {
  externalVetId: string;
  name: string;
  phoneNumber: string;
  batchCount: number;
  totalCommission: number;
  pendingCommission: number;
  readyCommission: number;
  paidCommission: number;
};

export type ExternalVetsOverviewStats = {
  pendingReviewCount: number;
  pendingReviewCommission: number;
  readyToPayCount: number;
  readyToPayCommission: number;
  initiatedCount: number;
  initiatedCommission: number;
  paidYtdCount: number;
  paidYtdCommission: number;
  externalVetCount: number;
  topVets: ExternalVetPerformanceRow[];
  /** Optional funnel stages (Phase 5). Filled by API or client enrich. */
  draftCount?: number;
  draftCommission?: number;
  pendingSonarwaCount?: number;
  pendingSonarwaCommission?: number;
};

export type CreateExternalVetInput = {
  name: string;
  phoneNumber: string;
  district?: string;
  sector?: string;
  bankName?: string;
  bankAccountNumber?: string;
  linkedUserId?: string;
};

export type CreateCommissionBatchInput = {
  externalVetId: string;
  payee: ExternalVetPayeeSnapshot;
  periodLabel: string;
  sourceFileName: string;
  /** Original claim-form workbook (multipart field `sourceDocument`). */
  sourceFile: File;
  /** % of net premium used for companyCommission (e.g. 3.5). */
  companyCommissionPercent: number;
  lines: Omit<
    ExternalVetCommissionLine,
    | 'id'
    | 'lineStatus'
    | 'reviewEvents'
    | 'verificationStatus'
    | 'verifiedAt'
    | 'verifiedByName'
    | 'verificationNote'
  >[];
};

/** Partial update while DRAFT | REJECTED. Sheet/lines optional (payee-only). */
export type UpdateCommissionBatchInput = {
  batchId: string;
  payee: ExternalVetPayeeSnapshot;
  periodLabel?: string;
  /** Always sent on PUT; builder falls back to DEFAULT if missing/invalid. */
  companyCommissionPercent: number;
  /** When set with lines, replaces the sheet and resets line reviews. */
  sourceFileName?: string;
  sourceFile?: File;
  lines?: Omit<
    ExternalVetCommissionLine,
    | 'id'
    | 'lineStatus'
    | 'reviewEvents'
    | 'verificationStatus'
    | 'verifiedAt'
    | 'verifiedByName'
    | 'verificationNote'
  >[];
};

export type WithdrawCommissionBatchInput = {
  batchId: string;
  reason: string;
};

/**
 * Vet (owner) or admin/super_admin may edit DRAFT and REJECTED batches.
 * SONARWA / finance cannot edit content.
 */
export function canEditCommissionBatch(args: {
  status: ExternalVetCommissionStatus;
  viewRole: ExternalVetsViewRole;
  /** For vet portal: true when the batch belongs to the signed-in vet. */
  isOwner?: boolean;
}): boolean {
  if (args.status !== 'DRAFT' && args.status !== 'REJECTED') return false;
  if (args.viewRole === 'admin' || args.viewRole === 'super_admin') return true;
  if (args.viewRole === 'vet') return args.isOwner !== false;
  return false;
}

/**
 * Vet (owner) or admin/super_admin may withdraw in-review batches back to DRAFT.
 */
export function canWithdrawCommissionBatch(args: {
  status: ExternalVetCommissionStatus;
  viewRole: ExternalVetsViewRole;
  isOwner?: boolean;
}): boolean {
  if (
    args.status !== 'PENDING_SONARWA_REVIEW' &&
    args.status !== 'PENDING_ADMIN_REVIEW'
  ) {
    return false;
  }
  if (args.viewRole === 'admin' || args.viewRole === 'super_admin') return true;
  if (args.viewRole === 'vet') return args.isOwner !== false;
  return false;
}

export type PlatformVetSearchHit = {
  userId: string;
  fullName: string;
  phoneNumber?: string;
  bankName?: string;
  bankAccountNumber?: string;
  email?: string;
};

/**
 * Line column order for UI previews, detail tables and exports. Mirrors the
 * claim form left-to-right, with the derived company commission appended.
 */
export const COMMISSION_LINE_COLUMN_KEYS = [
  'sn',
  'microchipNumber',
  'prodDate',
  'branch',
  'effecDate',
  'expiryDate',
  'contract',
  'typeLivestock',
  'clientId',
  'clientName',
  'clientDistrict',
  'clientSector',
  'sumInsured',
  'netPremium',
  'vetCommission',
  'companyCommission',
] as const satisfies ReadonlyArray<keyof Omit<ExternalVetCommissionLine, 'id'>>;

export type CommissionLineColumnKey = (typeof COMMISSION_LINE_COLUMN_KEYS)[number];

/**
 * Columns visible for a given portal role. Vets must not see company commission
 * amounts or rates — those are internal to SONARWA / ezInsure finance.
 */
export function commissionLineColumnsForAudience(
  audience: ExternalVetsViewRole | 'self_service',
): CommissionLineColumnKey[] {
  if (audience === 'vet' || audience === 'self_service') {
    return COMMISSION_LINE_COLUMN_KEYS.filter(
      (key) => key !== 'companyCommission',
    );
  }
  return [...COMMISSION_LINE_COLUMN_KEYS];
}

export function canViewCompanyCommission(
  audience: ExternalVetsViewRole | 'self_service',
): boolean {
  return audience !== 'vet' && audience !== 'self_service';
}

/** English labels shown for every claim-form column, whatever the upload language. */
export const COMMISSION_LINE_COLUMN_LABELS: Record<
  CommissionLineColumnKey,
  string
> = {
  sn: 'N°',
  microchipNumber: 'Microchip / Tag number',
  prodDate: 'Production date',
  branch: 'Branch / production district',
  effecDate: 'Effective date',
  expiryDate: 'Expiry date',
  contract: 'Contract number',
  typeLivestock: 'Livestock type',
  clientId: 'Client ID',
  clientName: 'Client name',
  clientDistrict: 'Client district',
  clientSector: 'Client sector',
  sumInsured: 'Sum insured (RWF)',
  netPremium: 'Net premium (RWF)',
  vetCommission: 'Agent commission (RWF)',
  companyCommission: 'Company commission (RWF)',
};

export function formatCommissionLineCell(
  line:
    | ExternalVetCommissionLine
    | Omit<ExternalVetCommissionLine, 'id'>
    | Omit<
        ExternalVetCommissionLine,
        | 'id'
        | 'lineStatus'
        | 'reviewEvents'
        | 'verificationStatus'
        | 'verifiedAt'
        | 'verifiedByName'
        | 'verificationNote'
      >,
  key: CommissionLineColumnKey,
): string {
  const value = line[key];
  if (
    key === 'sumInsured' ||
    key === 'netPremium' ||
    key === 'vetCommission' ||
    key === 'companyCommission'
  ) {
    return formatRwf(Number(value));
  }
  return String(value ?? '');
}

export const EXTERNAL_VET_STATUS_LABELS: Record<
  ExternalVetCommissionStatus,
  string
> = {
  DRAFT: 'Draft',
  PENDING_SONARWA_REVIEW: 'SONARWA review',
  PENDING_ADMIN_REVIEW: 'Admin review',
  READY_TO_BE_PAID: 'Ready to pay',
  PAYMENT_INITIATED: 'Payment initiated',
  PAID: 'Paid',
  AWAITING_SONARWA_REIMBURSEMENT: 'Awaiting reimbursement',
  REIMBURSED_BY_SONARWA: 'Reimbursed',
  REJECTED: 'Rejected',
};

export function isReimbursementStatus(
  status: ExternalVetCommissionStatus,
): status is ExternalVetReimbursementStatus {
  return (EXTERNAL_VET_REIMBURSEMENT_STATUSES as readonly string[]).includes(
    status,
  );
}

export function summarizeCommissionLines(
  lines: ExternalVetCommissionLineListItem[],
): ExternalVetCommissionLinesSummary {
  const batchIds = new Set<string>();
  const vetIds = new Set<string>();
  let totalVetCommission = 0;
  let totalCompanyCommission = 0;
  for (const line of lines) {
    batchIds.add(line.batchId);
    vetIds.add(line.externalVetId);
    totalVetCommission += line.vetCommission || 0;
    totalCompanyCommission += line.companyCommission || 0;
  }
  const money = calcReclaimBreakdown(
    totalVetCommission,
    totalCompanyCommission,
  );
  return {
    lineCount: lines.length,
    batchCount: batchIds.size,
    vetCount: vetIds.size,
    totalVetCommission: money.totalVetCommission,
    totalCompanyCommission: money.totalCompanyCommission,
    totalCommission: money.totalCommission,
    vat: money.vat,
    billableToSonarwa: money.billableToSonarwa,
  };
}

export function formatRwf(value: number): string {
  return formatMoney(Math.round(value));
}
