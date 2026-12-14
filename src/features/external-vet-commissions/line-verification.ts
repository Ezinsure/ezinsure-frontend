import type {
  ExternalVetCommissionLine,
  LineVerificationStatus,
} from './domain';

export type VerificationSummary = {
  total: number;
  unverified: number;
  verified: number;
  notFound: number;
  fraudSuspect: number;
  /** Rejected lines count as cleared for the advance gate. */
  rejectedCleared: number;
  /** Lines that still block send-to-admin / ready-to-pay. */
  blocking: number;
  /** verified + rejectedCleared */
  cleared: number;
};

export function resolveLineVerificationStatus(
  value: unknown,
): LineVerificationStatus {
  const raw = String(value ?? '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '_');
  if (raw === 'VERIFIED_IN_SONARWA' || raw === 'VERIFIED') {
    return 'VERIFIED_IN_SONARWA';
  }
  if (raw === 'NOT_FOUND') return 'NOT_FOUND';
  if (raw === 'FRAUD_SUSPECT' || raw === 'FRAUD') return 'FRAUD_SUSPECT';
  return 'UNVERIFIED';
}

/** A line clears the verification gate when verified, or when rejected from payout. */
export function lineClearsVerificationGate(
  line: Pick<ExternalVetCommissionLine, 'lineStatus' | 'verificationStatus'>,
): boolean {
  if (line.lineStatus === 'REJECTED') return true;
  return line.verificationStatus === 'VERIFIED_IN_SONARWA';
}

export function summarizeLineVerification(
  lines: Pick<
    ExternalVetCommissionLine,
    'lineStatus' | 'verificationStatus'
  >[],
): VerificationSummary {
  let unverified = 0;
  let verified = 0;
  let notFound = 0;
  let fraudSuspect = 0;
  let rejectedCleared = 0;
  let blocking = 0;
  let cleared = 0;

  for (const line of lines) {
    if (line.lineStatus === 'REJECTED') {
      rejectedCleared += 1;
      cleared += 1;
      continue;
    }
    switch (line.verificationStatus) {
      case 'VERIFIED_IN_SONARWA':
        verified += 1;
        cleared += 1;
        break;
      case 'NOT_FOUND':
        notFound += 1;
        blocking += 1;
        break;
      case 'FRAUD_SUSPECT':
        fraudSuspect += 1;
        blocking += 1;
        break;
      default:
        unverified += 1;
        blocking += 1;
        break;
    }
  }

  return {
    total: lines.length,
    unverified,
    verified,
    notFound,
    fraudSuspect,
    rejectedCleared,
    blocking,
    cleared,
  };
}

export function isBatchVerificationComplete(
  lines: Pick<
    ExternalVetCommissionLine,
    'lineStatus' | 'verificationStatus'
  >[],
): boolean {
  if (!lines.length) return false;
  return lines.every(lineClearsVerificationGate);
}

export function verificationGateMessage(
  summary: VerificationSummary,
): string {
  if (summary.blocking <= 0) return '';
  return `Verify every remaining line in SONARWA (or reject it) before advancing — ${summary.cleared} / ${summary.total} cleared, ${summary.blocking} still open.`;
}

export type SetLineVerificationInput = {
  batchId: string;
  lineId: string;
  status: Exclude<LineVerificationStatus, 'UNVERIFIED'> | 'UNVERIFIED';
  note?: string;
};
