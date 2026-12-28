/**
 * Normalize SONARWA contract strings to the leading numeric id.
 * Examples: `0731904|BASE|0000` → `0731904`, `0731904|RENV|0001` → `0731904`.
 */
export function normalizeContractKey(value: string | null | undefined): string {
  if (value == null) return '';
  const text = String(value).trim();
  if (!text) return '';

  const pipe = text.split('|')[0]?.trim() ?? text;
  const match = pipe.match(/(\d{5,})/);
  return match?.[1] ?? pipe.replace(/\s+/g, '').toUpperCase();
}

export function isRenewalContractRaw(contractRaw: string): boolean {
  return /\|RENV\|/i.test(contractRaw) || /\bRENV\b/i.test(contractRaw);
}
