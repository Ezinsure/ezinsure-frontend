const BASE = '/sonarwaProductions';

export const SONARWA_PRODUCTIONS_ENDPOINTS = {
  listImports: (params?: {
    periodYear?: number;
    periodMonth?: number;
    status?: string;
  }): string => {
    const search = new URLSearchParams();
    if (params?.periodYear) search.set('periodYear', String(params.periodYear));
    if (params?.periodMonth) {
      search.set('periodMonth', String(params.periodMonth));
    }
    if (params?.status) search.set('status', params.status);
    const qs = search.toString();
    return qs ? `${BASE}/imports?${qs}` : `${BASE}/imports`;
  },

  createImport: (): string => `${BASE}/imports`,

  scanImport: (): string => `${BASE}/imports/scan`,

  getImport: (id: string): string => `${BASE}/imports/${id}`,

  getImportMatch: (id: string): string => `${BASE}/imports/${id}/match`,

  reimbursements: (): string => `${BASE}/reimbursements`,

  postImport: (id: string): string => `${BASE}/imports/${id}/post`,

  voidImport: (id: string): string => `${BASE}/imports/${id}/void`,

  listContracts: (params: {
    periodYear?: number;
    periodMonth?: number;
    contractKey?: string;
    importId?: string;
    page?: number;
    pageSize?: number;
  }): string => {
    const search = new URLSearchParams();
    if (params.periodYear) search.set('periodYear', String(params.periodYear));
    if (params.periodMonth) search.set('periodMonth', String(params.periodMonth));
    if (params.contractKey) search.set('contractKey', params.contractKey);
    if (params.importId) search.set('importId', params.importId);
    if (params.page) search.set('page', String(params.page));
    if (params.pageSize) search.set('pageSize', String(params.pageSize));
    const qs = search.toString();
    return qs ? `${BASE}/contracts?${qs}` : `${BASE}/contracts`;
  },

  periodSummary: (periodYear: number, periodMonth: number): string => {
    const search = new URLSearchParams({
      periodYear: String(periodYear),
      periodMonth: String(periodMonth),
    });
    return `${BASE}/periodSummary?${search.toString()}`;
  },

  lookupContracts: (): string => `${BASE}/contracts/lookup`,

  reconciliation: (periodYear: number, periodMonth: number): string => {
    const search = new URLSearchParams({
      periodYear: String(periodYear),
      periodMonth: String(periodMonth),
    });
    return `${BASE}/reconciliation?${search.toString()}`;
  },
} as const;
