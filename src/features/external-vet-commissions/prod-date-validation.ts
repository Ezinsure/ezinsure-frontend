import { parseClaimFormDate } from './chip-history-conflicts';

export type ProdDateIssueCode = 'MISSING_PROD_DATE' | 'INVALID_PROD_DATE';

export type ProdDateIssue = {
  /** 0-based index in the lines array. */
  rowIndex: number;
  sn: number;
  contract: string;
  prodDateRaw: string;
  code: ProdDateIssueCode;
  message: string;
};

export type ProdDateIssueReport = {
  issues: ProdDateIssue[];
  issueRowIndexes: Set<number>;
  missingCount: number;
  invalidCount: number;
  hasBlockingIssues: boolean;
  summaryMessage: string;
};

type ProdDateLine = {
  sn?: number;
  contract?: string | null;
  prodDate?: string | null;
};

/**
 * Production month comes from `prodDate` only. A blank or unreadable
 * production date blocks the claim; `effecDate` is the cover start and is
 * never used as a stand-in.
 */
export function analyzeRequiredProdDates(
  lines: ProdDateLine[],
): ProdDateIssueReport {
  const issues: ProdDateIssue[] = [];

  lines.forEach((line, rowIndex) => {
    const prodDateRaw = (line.prodDate ?? '').trim();
    const sn = line.sn ?? rowIndex + 1;
    const contract = (line.contract ?? '').trim();

    if (!prodDateRaw) {
      issues.push({
        rowIndex,
        sn,
        contract,
        prodDateRaw: '',
        code: 'MISSING_PROD_DATE',
        message: `Row ${sn}: production date is required.`,
      });
      return;
    }

    if (!parseClaimFormDate(prodDateRaw)) {
      issues.push({
        rowIndex,
        sn,
        contract,
        prodDateRaw,
        code: 'INVALID_PROD_DATE',
        message: `Row ${sn}: production date "${prodDateRaw}" could not be read.`,
      });
    }
  });

  const issueRowIndexes = new Set(issues.map((issue) => issue.rowIndex));
  const missingCount = issues.filter(
    (issue) => issue.code === 'MISSING_PROD_DATE',
  ).length;
  const invalidCount = issues.filter(
    (issue) => issue.code === 'INVALID_PROD_DATE',
  ).length;
  const hasBlockingIssues = issues.length > 0;

  const parts: string[] = [];
  if (missingCount) {
    parts.push(
      `${missingCount} row${missingCount === 1 ? '' : 's'} missing production date`,
    );
  }
  if (invalidCount) {
    parts.push(
      `${invalidCount} row${invalidCount === 1 ? '' : 's'} with an unreadable production date`,
    );
  }

  const summaryMessage = hasBlockingIssues
    ? `Fix the sheet and re-upload before continuing: ${parts.join('; ')}. Production month uses the production date only.`
    : '';

  return {
    issues,
    issueRowIndexes,
    missingCount,
    invalidCount,
    hasBlockingIssues,
    summaryMessage,
  };
}

export function assertRequiredProdDates(lines: ProdDateLine[]): void {
  const report = analyzeRequiredProdDates(lines);
  if (report.hasBlockingIssues) {
    throw new Error(report.summaryMessage);
  }
}
