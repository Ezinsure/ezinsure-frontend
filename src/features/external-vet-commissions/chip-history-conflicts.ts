import { normalizeMicrochip } from './normalize-microchip';
import type { ExternalVetCommissionStatus, ExternalVetLineStatus } from './domain';

/** Cattle / pig policy term used for the 1-year renewal rule. */
export const LIVESTOCK_POLICY_TERM_MS = 365 * 24 * 60 * 60 * 1000;

export type MicrochipHistoryConflict = {
  microchip: string;
  microchipNormalized: string;
  reason: 'ACTIVE_POLICY_CONFLICT';
  conflictingBatchId: string;
  conflictingBatchNumber?: string;
  conflictingLineId: string;
  insuranceStartAt?: string;
  insuranceEndAt?: string;
  message: string;
};

export type CheckMicrochipConflictsInput = {
  microchips: string[];
  /** When editing / resubmitting, ignore lines from this batch. */
  excludeBatchId?: string;
};

export type CheckMicrochipConflictsResult = {
  conflicts: MicrochipHistoryConflict[];
};

export type PriorChipClaimLine = {
  id: string;
  microchipNumber?: string | null;
  effecDate?: string | null;
  expiryDate?: string | null;
  lineStatus: ExternalVetLineStatus;
  batchId: string;
  batchNumber?: string;
  batchStatus: ExternalVetCommissionStatus;
};

/** Batch statuses that still count as an open or settled claim history hit. */
export function batchStatusCountsForChipHistory(
  status: ExternalVetCommissionStatus,
): boolean {
  return status !== 'REJECTED';
}

/** Parse claim-form / ISO dates into a local calendar Date at midnight. */
export function parseClaimFormDate(
  value: string | null | undefined,
): Date | undefined {
  if (!value) return undefined;
  const text = String(value).trim();
  if (!text) return undefined;

  const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) {
    const date = new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
    return Number.isNaN(date.getTime()) ? undefined : date;
  }

  const dmy = text.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})$/);
  if (dmy) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]);
    let year = Number(dmy[3]);
    if (year < 100) year += 2000;
    const date = new Date(year, month - 1, day);
    return Number.isNaN(date.getTime()) ? undefined : date;
  }

  const fallback = new Date(text);
  return Number.isNaN(fallback.getTime()) ? undefined : fallback;
}

function startOfToday(now: Date): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

/**
 * Renewal is allowed when prior cover is expired, or ≥ 1 year has elapsed
 * since the prior effective / policy start date.
 */
export function isChipRenewalAllowed(
  prior: Pick<PriorChipClaimLine, 'effecDate' | 'expiryDate'>,
  now: Date = new Date(),
): boolean {
  const today = startOfToday(now);
  const start = parseClaimFormDate(prior.effecDate);
  const explicitEnd = parseClaimFormDate(prior.expiryDate);
  const end =
    explicitEnd ??
    (start
      ? new Date(start.getTime() + LIVESTOCK_POLICY_TERM_MS)
      : undefined);

  if (end && end.getTime() <= today.getTime()) return true;
  if (start && today.getTime() - start.getTime() >= LIVESTOCK_POLICY_TERM_MS) {
    return true;
  }
  // No usable dates → treat as still active (block) so fraud cannot slip through.
  if (!start && !end) return false;
  return false;
}

function toIsoDate(date: Date | undefined): string | undefined {
  if (!date) return undefined;
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Compare requested chips against prior claim lines and return structured
 * ACTIVE_POLICY_CONFLICT rows (one per requested chip that still conflicts).
 */
export function findHistoryChipConflicts(
  requestedMicrochips: string[],
  priorLines: PriorChipClaimLine[],
  options?: { excludeBatchId?: string; now?: Date },
): MicrochipHistoryConflict[] {
  const now = options?.now ?? new Date();
  const wanted = new Map<string, string>();
  for (const raw of requestedMicrochips) {
    const normalized = normalizeMicrochip(raw);
    if (!normalized) continue;
    if (!wanted.has(normalized)) wanted.set(normalized, raw);
  }
  if (!wanted.size) return [];

  const conflicts: MicrochipHistoryConflict[] = [];
  const alreadyHit = new Set<string>();

  for (const line of priorLines) {
    if (options?.excludeBatchId && line.batchId === options.excludeBatchId) {
      continue;
    }
    if (!batchStatusCountsForChipHistory(line.batchStatus)) continue;
    if (line.lineStatus === 'REJECTED') continue;

    const normalized = normalizeMicrochip(line.microchipNumber);
    if (!normalized || !wanted.has(normalized) || alreadyHit.has(normalized)) {
      continue;
    }
    if (isChipRenewalAllowed(line, now)) continue;

    const start = parseClaimFormDate(line.effecDate);
    const end =
      parseClaimFormDate(line.expiryDate) ??
      (start
        ? new Date(start.getTime() + LIVESTOCK_POLICY_TERM_MS)
        : undefined);
    const display = wanted.get(normalized) ?? normalized;
    const batchLabel = line.batchNumber?.trim() || line.batchId;

    conflicts.push({
      microchip: display,
      microchipNormalized: normalized,
      reason: 'ACTIVE_POLICY_CONFLICT',
      conflictingBatchId: line.batchId,
      conflictingBatchNumber: line.batchNumber,
      conflictingLineId: line.id,
      insuranceStartAt: toIsoDate(start),
      insuranceEndAt: toIsoDate(end),
      message: `Microchip / tag "${normalized}" already appears on request ${batchLabel} with cover still inside the 1-year term. Fix the sheet or wait until renewal is allowed.`,
    });
    alreadyHit.add(normalized);
  }

  return conflicts;
}

export function historyConflictsSummaryMessage(
  conflicts: MicrochipHistoryConflict[],
): string {
  if (!conflicts.length) return '';
  const n = conflicts.length;
  return `Fix the sheet and re-upload before continuing: ${n} microchip${
    n === 1 ? '' : 's'
  } conflict with prior claims inside the 1-year term.`;
}
