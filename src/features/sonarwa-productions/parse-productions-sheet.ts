import {
  isRenewalContractRaw,
  normalizeContractKey,
} from './normalize-contract-key';
import type { SonarwaProductionContract } from './domain';

type ParsedContract = Omit<
  SonarwaProductionContract,
  'id' | 'importId' | 'periodYear' | 'periodMonth'
>;

export type ParseProductionsSheetResult = {
  contracts: ParsedContract[];
  fileCommissionPlusVatSum: number | null;
  errors: string[];
  warnings: string[];
};

type ColumnKey =
  | 'transactionDate'
  | 'branch'
  | 'contract'
  | 'classe'
  | 'clientName'
  | 'clientNo'
  | 'rateOthers'
  | 'netPremium'
  | 'vat'
  | 'commissionDue'
  | 'commissionPlusVat'
  | 'totPremium';

const COLUMN_ALIASES: Record<ColumnKey, string[]> = {
  transactionDate: ['transaction date', 'trans date', 'date'],
  branch: ['branch', 'agence'],
  contract: ['contract', 'police', 'policy'],
  classe: ['classe', 'class', 'product'],
  clientName: ['client name', 'assuré', 'assure', 'insured'],
  clientNo: ['client no', 'client number', 'client id', 'n° client'],
  rateOthers: ['rate others', 'rate', 'taux'],
  netPremium: ['net premium', 'prime nette'],
  vat: ['vat', 'tva'],
  commissionDue: ['commission due', 'commission'],
  commissionPlusVat: ['commission + vat', 'commission+vat', 'commission plus vat'],
  totPremium: ['tot premium', 'total premium', 'prime totale'],
};

function normalizeHeader(value: string): string {
  return value
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/[^\w +]/g, '')
    .trim();
}

function cellString(raw: unknown): string {
  if (raw == null) return '';
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    if (Number.isInteger(raw) && Math.abs(raw) <= Number.MAX_SAFE_INTEGER) {
      return String(raw);
    }
    return String(raw);
  }
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    const d = String(raw.getDate()).padStart(2, '0');
    const m = String(raw.getMonth() + 1).padStart(2, '0');
    return `${d}/${m}/${raw.getFullYear()}`;
  }
  return String(raw).trim();
}

function parseAmount(raw: string): number {
  const text = raw.replace(/[\s,']/g, '').replace(/rwf|frw/gi, '').trim();
  if (!text) return 0;
  const value = Number(text);
  return Number.isFinite(value) ? value : NaN;
}

function scoreHeader(header: string, aliases: string[]): number {
  const h = normalizeHeader(header);
  if (!h) return 0;
  let best = 0;
  for (const alias of aliases) {
    const a = normalizeHeader(alias);
    if (h === a) best = Math.max(best, 100);
    else if (h.includes(a) || a.includes(h)) best = Math.max(best, 70);
  }
  return best;
}

function resolveColumns(headerRow: string[]): Map<ColumnKey, number> {
  const map = new Map<ColumnKey, number>();
  const used = new Set<number>();
  const keys = Object.keys(COLUMN_ALIASES) as ColumnKey[];

  type Candidate = { key: ColumnKey; index: number; score: number };
  const candidates: Candidate[] = [];
  headerRow.forEach((header, index) => {
    for (const key of keys) {
      const score = scoreHeader(header, COLUMN_ALIASES[key]);
      if (score >= 60) candidates.push({ key, index, score });
    }
  });
  candidates.sort((a, b) => b.score - a.score || a.index - b.index);

  for (const candidate of candidates) {
    if (map.has(candidate.key) || used.has(candidate.index)) continue;
    map.set(candidate.key, candidate.index);
    used.add(candidate.index);
  }
  return map;
}

function isLikelyFooterRow(
  contract: string,
  amounts: { commissionPlusVat: number; netPremium: number; totPremium: number },
): boolean {
  if (contract) return false;
  // Footer often has only commission+VAT (or total) filled.
  const filled =
    (amounts.commissionPlusVat > 0 ? 1 : 0) +
    (amounts.netPremium > 0 ? 1 : 0) +
    (amounts.totPremium > 0 ? 1 : 0);
  return amounts.commissionPlusVat > 0 && filled <= 2;
}

export async function parseProductionsSheet(
  file: File,
): Promise<ParseProductionsSheetResult> {
  const errors: string[] = [];
  const warnings: string[] = [];
  const XLSX = await import('@e965/xlsx');
  const workbook = XLSX.read(await file.arrayBuffer(), {
    type: 'array',
    cellDates: true,
  });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) {
    return {
      contracts: [],
      fileCommissionPlusVatSum: null,
      errors: ['Workbook has no sheets'],
      warnings,
    };
  }

  const matrix = XLSX.utils.sheet_to_json<(string | number | Date | null)[]>(
    workbook.Sheets[sheetName],
    { header: 1, defval: '', raw: true },
  ) as unknown[][];

  let headerIndex = -1;
  let columns = new Map<ColumnKey, number>();
  for (let i = 0; i < Math.min(matrix.length, 40); i += 1) {
    const row = (matrix[i] ?? []).map((cell) => cellString(cell));
    const resolved = resolveColumns(row);
    if (resolved.has('contract') && resolved.size >= 3) {
      headerIndex = i;
      columns = resolved;
      break;
    }
  }

  if (headerIndex < 0 || !columns.has('contract')) {
    return {
      contracts: [],
      fileCommissionPlusVatSum: null,
      errors: [
        'Could not find a productions header row with a CONTRACT column. Use the SONARWA monthly export.',
      ],
      warnings,
    };
  }

  const contracts: ParsedContract[] = [];
  let fileCommissionPlusVatSum: number | null = null;

  const read = (row: unknown[], key: ColumnKey): string => {
    const index = columns.get(key);
    if (index == null) return '';
    return cellString(row[index]);
  };

  for (let r = headerIndex + 1; r < matrix.length; r += 1) {
    const row = matrix[r] ?? [];
    const hasAny = row.some((cell) => cellString(cell) !== '');
    if (!hasAny) continue;

    const contractRaw = read(row, 'contract');
    const amounts = {
      rateOthers: parseAmount(read(row, 'rateOthers')),
      netPremium: parseAmount(read(row, 'netPremium')),
      vat: parseAmount(read(row, 'vat')),
      commissionDue: parseAmount(read(row, 'commissionDue')),
      commissionPlusVat: parseAmount(read(row, 'commissionPlusVat')),
      totPremium: parseAmount(read(row, 'totPremium')),
    };

    if (
      Object.values(amounts).some((value) => Number.isNaN(value))
    ) {
      warnings.push(`Row ${r + 1}: skipped — amount could not be parsed.`);
      continue;
    }

    if (isLikelyFooterRow(contractRaw, amounts)) {
      fileCommissionPlusVatSum = amounts.commissionPlusVat;
      break;
    }

    if (!contractRaw) {
      warnings.push(`Row ${r + 1}: skipped — missing contract.`);
      continue;
    }

    const contractKey = normalizeContractKey(contractRaw);
    if (!contractKey) {
      warnings.push(`Row ${r + 1}: skipped — could not normalize contract.`);
      continue;
    }

    contracts.push({
      rowIndex: contracts.length,
      transactionDate: read(row, 'transactionDate'),
      branch: read(row, 'branch'),
      contractRaw,
      contractKey,
      isRenewal: isRenewalContractRaw(contractRaw),
      classe: read(row, 'classe'),
      clientName: read(row, 'clientName'),
      clientNo: read(row, 'clientNo'),
      ...amounts,
    });
  }

  if (!contracts.length) {
    errors.push('No contract rows were found in the productions file.');
  }

  return { contracts, fileCommissionPlusVatSum, errors, warnings };
}
