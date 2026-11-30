/**
 * Canonical microchip / ear-tag form for duplicate checks and history lookups.
 * Empty after normalize means the chip is missing (cannot claim without one).
 */
export function normalizeMicrochip(value: string | null | undefined): string {
  if (value == null) return '';
  return String(value)
    .trim()
    .toUpperCase()
    .replace(/[\s\-_.]/g, '');
}
