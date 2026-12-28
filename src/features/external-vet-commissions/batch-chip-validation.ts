import { normalizeMicrochip } from './normalize-microchip';

export type BatchChipIssueCode = 'MISSING_MICROCHIP' | 'DUPLICATE_IN_BATCH';

export type BatchChipIssue = {
  /** 0-based index in the lines array. */
  rowIndex: number;
  sn: number;
  contract: string;
  microchipRaw: string;
  microchipNormalized: string;
  code: BatchChipIssueCode;
  message: string;
};

export type BatchChipIssueReport = {
  issues: BatchChipIssue[];
  /** Row indexes that have any blocking chip issue. */
  issueRowIndexes: Set<number>;
  duplicateNormalizedChips: string[];
  missingCount: number;
  duplicateRowCount: number;
  hasBlockingIssues: boolean;
  summaryMessage: string;
};

type ChipLine = {
  sn?: number;
  microchipNumber?: string | null;
  contract?: string | null;
};

/**
 * Within-batch chip rules (P1):
 * - Missing / blank chip after normalize → MISSING_MICROCHIP on that row
 * - Same normalized chip on >1 rows → DUPLICATE_IN_BATCH on every row in the group
 */
export function analyzeBatchChipIssues(lines: ChipLine[]): BatchChipIssueReport {
  const issues: BatchChipIssue[] = [];
  const byChip = new Map<string, number[]>();

  lines.forEach((line, rowIndex) => {
    const microchipRaw = line.microchipNumber ?? '';
    const microchipNormalized = normalizeMicrochip(microchipRaw);
    const sn = line.sn ?? rowIndex + 1;
    const contract = (line.contract ?? '').trim();

    if (!microchipNormalized) {
      issues.push({
        rowIndex,
        sn,
        contract,
        microchipRaw,
        microchipNormalized: '',
        code: 'MISSING_MICROCHIP',
        message: `Row ${sn}: microchip / tag is required.`,
      });
      return;
    }

    const group = byChip.get(microchipNormalized) ?? [];
    group.push(rowIndex);
    byChip.set(microchipNormalized, group);
  });

  const duplicateNormalizedChips: string[] = [];
  for (const [chip, indexes] of byChip) {
    if (indexes.length < 2) continue;
    duplicateNormalizedChips.push(chip);
    for (const rowIndex of indexes) {
      const line = lines[rowIndex];
      const sn = line?.sn ?? rowIndex + 1;
      issues.push({
        rowIndex,
        sn,
        contract: (line?.contract ?? '').trim(),
        microchipRaw: line?.microchipNumber ?? '',
        microchipNormalized: chip,
        code: 'DUPLICATE_IN_BATCH',
        message: `Row ${sn}: microchip / tag "${chip}" appears ${indexes.length} times in this sheet.`,
      });
    }
  }

  duplicateNormalizedChips.sort();

  const issueRowIndexes = new Set(issues.map((i) => i.rowIndex));
  const missingCount = issues.filter((i) => i.code === 'MISSING_MICROCHIP').length;
  const duplicateRowCount = issues.filter((i) => i.code === 'DUPLICATE_IN_BATCH').length;
  const hasBlockingIssues = issues.length > 0;

  const parts: string[] = [];
  if (duplicateNormalizedChips.length) {
    parts.push(
      `${duplicateNormalizedChips.length} duplicate microchip${
        duplicateNormalizedChips.length === 1 ? '' : 's'
      } (${duplicateRowCount} rows)`,
    );
  }
  if (missingCount) {
    parts.push(
      `${missingCount} row${missingCount === 1 ? '' : 's'} missing microchip / tag`,
    );
  }

  const summaryMessage = hasBlockingIssues
    ? `Fix the sheet and re-upload before continuing: ${parts.join('; ')}.`
    : '';

  return {
    issues,
    issueRowIndexes,
    duplicateNormalizedChips,
    missingCount,
    duplicateRowCount,
    hasBlockingIssues,
    summaryMessage,
  };
}

export function assertNoBlockingChipIssues(lines: ChipLine[]): void {
  const report = analyzeBatchChipIssues(lines);
  if (report.hasBlockingIssues) {
    throw new Error(report.summaryMessage);
  }
}
