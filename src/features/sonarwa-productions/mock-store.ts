import type {
  SonarwaProductionContract,
  SonarwaProductionImport,
} from './domain';

const STORAGE_KEY = 'ezinsure.sonarwaProductions.v1';

type StoreShape = {
  imports: SonarwaProductionImport[];
  contracts: SonarwaProductionContract[];
};

function emptyStore(): StoreShape {
  return { imports: [], contracts: [] };
}

export function readProductionsStore(): StoreShape {
  if (typeof window === 'undefined') return emptyStore();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyStore();
    const parsed = JSON.parse(raw) as StoreShape;
    return {
      imports: Array.isArray(parsed.imports) ? parsed.imports : [],
      contracts: Array.isArray(parsed.contracts) ? parsed.contracts : [],
    };
  } catch {
    return emptyStore();
  }
}

export function writeProductionsStore(store: StoreShape): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
}

export function newId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random()
    .toString(36)
    .slice(2, 8)}`;
}
