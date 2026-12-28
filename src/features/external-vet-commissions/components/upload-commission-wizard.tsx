'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  Download,
  FileSpreadsheet,
  Loader2,
  Search,
  Upload,
  UserPlus,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { todayDateInputValue } from '@/utils/date-formatter';
import { useExternalVetCommissionsApi } from '../api';
import {
  COMMISSION_LINE_COLUMN_LABELS,
  calcCompanyCommission,
  commissionLineColumnsForAudience,
  formatCommissionLineCell,
  formatRwf,
  resolveCompanyCommissionPercent,
  type ExternalVet,
  type ExternalVetCommissionBatch,
  type ExternalVetCommissionLine,
  type ExternalVetPayeeSnapshot,
  type PlatformVetSearchHit,
} from '../domain';
import {
  FALLBACK_LIVESTOCK_COMPANY_COMMISSION_PERCENT,
  useCompanyCommissionDefaultsApi,
} from '@/features/org-commission-settings';
import type { ClaimFormLanguage } from '../commission-sheet-schema';
import { downloadCommissionClaimForm } from '../export/commission-sheet-template';
import {
  parseCommissionSheet,
  type ColumnMatch,
} from '../parse-commission-sheet';
import { analyzeBatchChipIssues } from '../batch-chip-validation';
import { analyzeRequiredProdDates } from '../prod-date-validation';
import {
  historyConflictsSummaryMessage,
  type MicrochipHistoryConflict,
} from '../chip-history-conflicts';
import { normalizeMicrochip } from '../normalize-microchip';
import {
  normalizeContractKey,
  periodLabel as productionsPeriodLabel,
  useSonarwaProductionsApi,
  type SonarwaProductionsLookupHit,
} from '@/features/sonarwa-productions';
// Hint-only: never auto-approves claims from productions match.
import {
  emptyPayeeSnapshot,
  payeeFormComplete,
  VetPayeeFields,
} from './vet-payee-fields';

type Props = {
  open: boolean;
  onClose: () => void;
  onCreated: () => void;
  /**
   * When set, skip payee assignment UI and bind the claim to this authenticated
   * vet (linkedUserId / registry auto-resolve).
   */
  selfServiceProfile?: {
    userId: string;
    fullName: string;
    phoneNumber?: string;
    district?: string;
    sector?: string;
    bankName?: string;
    bankAccountNumber?: string;
  };
  /** Create a new draft, or edit an existing DRAFT / REJECTED batch. */
  mode?: 'create' | 'edit';
  /** Required when mode is `edit`. */
  editBatch?: ExternalVetCommissionBatch | null;
};

type AssignMode = 'search' | 'new';

/** Digits only — used to collapse duplicate registry entries for the same person. */
function normalizePhone(phone: string): string {
  return phone.replace(/\D/g, '');
}

/**
 * The registry can accumulate the same vet under multiple ids (re-uploads).
 * Prefer the first record for each unique phone, falling back to name+account.
 */
function dedupeExternalVets(vets: ExternalVet[]): ExternalVet[] {
  const seen = new Set<string>();
  const unique: ExternalVet[] = [];

  for (const vet of vets) {
    const phone = normalizePhone(vet.phoneNumber);
    const key = phone
      ? `p:${phone}`
      : `n:${vet.name.trim().toLowerCase()}|${normalizePhone(vet.bankAccountNumber ?? '')}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(vet);
  }

  return unique;
}

function dedupePlatformHits(hits: PlatformVetSearchHit[]): PlatformVetSearchHit[] {
  const seen = new Set<string>();
  const unique: PlatformVetSearchHit[] = [];

  for (const hit of hits) {
    const phone = normalizePhone(hit.phoneNumber ?? '');
    const key =
      hit.userId ||
      (phone ? `p:${phone}` : `n:${hit.fullName.trim().toLowerCase()}`);
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(hit);
  }

  return unique;
}

const PREVIEW_MONO_KEYS = new Set([
  'sn',
  'microchipNumber',
  'contract',
  'clientId',
]);

const PREVIEW_MONEY_KEYS = new Set([
  'sumInsured',
  'netPremium',
  'vetCommission',
  'companyCommission',
]);

export function UploadCommissionWizard({
  open,
  onClose,
  onCreated,
  selfServiceProfile,
  mode = 'create',
  editBatch = null,
}: Props) {
  const api = useExternalVetCommissionsApi();
  const productionsApi = useSonarwaProductionsApi();
  const defaultsApi = useCompanyCommissionDefaultsApi();
  const { showToast, ToastContainer } = useToast();
  const isSelfService = Boolean(selfServiceProfile);
  const isEdit = mode === 'edit' && Boolean(editBatch?.id);

  // Self-service: start on upload; admin: start on vet assignment
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [file, setFile] = useState<File | null>(null);
  const [periodLabel, setPeriodLabel] = useState('');
  const [companyCommissionPercent, setCompanyCommissionPercent] = useState(
    FALLBACK_LIVESTOCK_COMPANY_COMMISSION_PERCENT,
  );
  const [orgLivestockRate, setOrgLivestockRate] = useState(
    FALLBACK_LIVESTOCK_COMPANY_COMMISSION_PERCENT,
  );
  const [sheetLines, setSheetLines] = useState<
    Omit<
      ExternalVetCommissionLine,
      | 'id'
      | 'lineStatus'
      | 'reviewEvents'
      | 'verificationStatus'
      | 'verifiedAt'
      | 'verifiedByName'
      | 'verificationNote'
    >[]
  >([]);
  const [parseErrors, setParseErrors] = useState<string[]>([]);
  const [parseWarnings, setParseWarnings] = useState<string[]>([]);
  const [columnMatches, setColumnMatches] = useState<ColumnMatch[]>([]);
  const [detectedLanguage, setDetectedLanguage] = useState<
    ClaimFormLanguage | undefined
  >();
  const [historyConflicts, setHistoryConflicts] = useState<
    MicrochipHistoryConflict[]
  >([]);
  const [historyCheckBusy, setHistoryCheckBusy] = useState(false);
  const [historyCheckError, setHistoryCheckError] = useState<string>();
  const [productionHits, setProductionHits] = useState<
    SonarwaProductionsLookupHit[]
  >([]);
  const [productionLookupBusy, setProductionLookupBusy] = useState(false);
  const [isParsing, setIsParsing] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [templateBusy, setTemplateBusy] = useState<ClaimFormLanguage | null>(
    null,
  );

  const [externalVets, setExternalVets] = useState<ExternalVet[]>([]);
  const [platformHits, setPlatformHits] = useState<PlatformVetSearchHit[]>([]);
  const [isLoadingVets, setIsLoadingVets] = useState(false);
  const [isSearchingPlatform, setIsSearchingPlatform] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [assignMode, setAssignMode] = useState<AssignMode>('new');
  const [selectedExternalVetId, setSelectedExternalVetId] = useState<
    string | null
  >(null);
  const [linkedUserId, setLinkedUserId] = useState<string | undefined>();
  const [payee, setPayee] = useState<ExternalVetPayeeSnapshot>(emptyPayeeSnapshot);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void defaultsApi
      .getDefaults()
      .then((defaults) => {
        if (cancelled) return;
        const rate = defaults.livestockCompanyCommissionPercent;
        setOrgLivestockRate(rate);
        // Never overwrite an edit batch's stored rate with the org default.
        if (!(mode === 'edit' && editBatch?.id)) {
          setCompanyCommissionPercent(rate);
        }
      })
      .catch(() => {
        if (cancelled) return;
        setOrgLivestockRate(FALLBACK_LIVESTOCK_COMPANY_COMMISSION_PERCENT);
        if (!(mode === 'edit' && editBatch?.id)) {
          setCompanyCommissionPercent(
            FALLBACK_LIVESTOCK_COMPANY_COMMISSION_PERCENT,
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [defaultsApi, open, mode, editBatch?.id]);

  function resetWizardState() {
    setStep(1);
    setFile(null);
    setPeriodLabel('');
    setCompanyCommissionPercent(orgLivestockRate);
    setSheetLines([]);
    setParseErrors([]);
    setParseWarnings([]);
    setColumnMatches([]);
    setDetectedLanguage(undefined);
    setHistoryConflicts([]);
    setHistoryCheckBusy(false);
    setHistoryCheckError(undefined);
    setProductionHits([]);
    setProductionLookupBusy(false);
    setSelectedExternalVetId(null);
    setLinkedUserId(undefined);
    setPayee(emptyPayeeSnapshot());
    setAssignMode('new');
    setSearchQuery('');
    setPlatformHits([]);
    setIsSubmitting(false);
  }

  /** Clear form after the parent closes the modal — avoids an empty shell while still open. */
  useEffect(() => {
    if (open) return;
    resetWizardState();
  }, [open, orgLivestockRate]);

  useEffect(() => {
    if (!open) return;
    if (isEdit && editBatch) {
      setStep(1);
      setSelectedExternalVetId(editBatch.externalVetId);
      setPeriodLabel(editBatch.periodLabel ?? '');
      setCompanyCommissionPercent(
        resolveCompanyCommissionPercent(
          editBatch.companyCommissionPercent,
          orgLivestockRate,
          FALLBACK_LIVESTOCK_COMPANY_COMMISSION_PERCENT,
        ),
      );
      setPayee({ ...editBatch.payee });
      setSheetLines(
        editBatch.lines.map(
          ({
            id: _id,
            lineStatus: _s,
            reviewEvents: _e,
            verificationStatus: _v,
            verifiedAt: _va,
            verifiedByName: _vn,
            verificationNote: _note,
            ...rest
          }) => rest,
        ),
      );
      setFile(null);
      setParseErrors([]);
      setParseWarnings([]);
      setColumnMatches([]);
      setDetectedLanguage(undefined);
      setAssignMode('search');
      return;
    }
    if (isSelfService && selfServiceProfile) {
      setStep(1);
      setAssignMode('new');
      setLinkedUserId(selfServiceProfile.userId);
      setCompanyCommissionPercent(orgLivestockRate);
      setPayee((prev) => ({
        ...prev,
        name: selfServiceProfile.fullName,
        phoneNumber: selfServiceProfile.phoneNumber || prev.phoneNumber,
        district: selfServiceProfile.district || prev.district,
        sector: selfServiceProfile.sector || prev.sector,
        bankName: selfServiceProfile.bankName || prev.bankName,
        bankAccountNumber:
          selfServiceProfile.bankAccountNumber || prev.bankAccountNumber,
      }));
      // Prefer registry /vets/me so district, sector, and bank auto-fill.
      let cancelled = false;
      void api
        .resolveMyExternalVet(selfServiceProfile)
        .then((mine) => {
          if (cancelled) return;
          setSelectedExternalVetId(mine.id);
          setPayee({
            name: mine.name || selfServiceProfile.fullName,
            phoneNumber:
              mine.phoneNumber ||
              selfServiceProfile.phoneNumber ||
              '',
            district: mine.district || selfServiceProfile.district || '',
            sector: mine.sector || selfServiceProfile.sector || '',
            commissionRequestDate: todayDateInputValue(),
            bankName: mine.bankName || selfServiceProfile.bankName || '',
            bankAccountNumber:
              mine.bankAccountNumber ||
              selfServiceProfile.bankAccountNumber ||
              '',
          });
        })
        .catch(() => {
          /* keep profile snapshot; submit will retry resolve */
        });
      return () => {
        cancelled = true;
      };
    }
    let cancelled = false;
    setIsLoadingVets(true);
    void api
      .listExternalVets()
      .then((rows) => {
        if (!cancelled) setExternalVets(dedupeExternalVets(rows));
      })
      .catch(() => {
        if (!cancelled) {
          setExternalVets([]);
          showToast('Could not load external vets', 'error');
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoadingVets(false);
      });
    return () => {
      cancelled = true;
    };
  }, [
    api,
    open,
    showToast,
    isSelfService,
    selfServiceProfile,
    orgLivestockRate,
    isEdit,
    editBatch,
  ]);

  useEffect(() => {
    if (!open || assignMode !== 'search') return;
    let cancelled = false;
    const handle = setTimeout(() => {
      setIsSearchingPlatform(true);
      void api
        .searchPlatformVets(searchQuery)
        .then((rows) => {
          if (!cancelled) setPlatformHits(dedupePlatformHits(rows));
        })
        .catch(() => {
          if (!cancelled) setPlatformHits([]);
        })
        .finally(() => {
          if (!cancelled) setIsSearchingPlatform(false);
        });
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(handle);
    };
  }, [api, assignMode, open, searchQuery]);

  const effectiveCompanyCommissionPercent = resolveCompanyCommissionPercent(
    isSelfService ? orgLivestockRate : companyCommissionPercent,
    editBatch?.companyCommissionPercent,
    orgLivestockRate,
    FALLBACK_LIVESTOCK_COMPANY_COMMISSION_PERCENT,
  );

  const lines = useMemo(
    () =>
      sheetLines.map((line) => ({
        ...line,
        companyCommission: calcCompanyCommission(
          line.netPremium,
          effectiveCompanyCommissionPercent,
        ),
      })),
    [sheetLines, effectiveCompanyCommissionPercent],
  );

  const chipIssueReport = useMemo(() => analyzeBatchChipIssues(lines), [lines]);
  const prodDateIssueReport = useMemo(
    () => analyzeRequiredProdDates(lines),
    [lines],
  );

  const historyConflictByChip = useMemo(() => {
    const map = new Map<string, MicrochipHistoryConflict>();
    for (const conflict of historyConflicts) {
      map.set(conflict.microchipNormalized, conflict);
    }
    return map;
  }, [historyConflicts]);

  const hasHistoryConflicts = historyConflicts.length > 0;
  const chipGateBlocked =
    chipIssueReport.hasBlockingIssues ||
    prodDateIssueReport.hasBlockingIssues ||
    hasHistoryConflicts ||
    historyCheckBusy ||
    Boolean(historyCheckError);

  useEffect(() => {
    if (!open || step !== 3 || !lines.length || chipIssueReport.hasBlockingIssues) {
      setHistoryConflicts([]);
      setHistoryCheckError(undefined);
      setHistoryCheckBusy(false);
      setProductionHits([]);
      setProductionLookupBusy(false);
      return;
    }

    let cancelled = false;
    setHistoryCheckBusy(true);
    setHistoryCheckError(undefined);
    setProductionLookupBusy(true);

    void api
      .checkMicrochipConflicts({
        microchips: lines.map((line) => line.microchipNumber),
        excludeBatchId: editBatch?.id,
      })
      .then((result) => {
        if (cancelled) return;
        setHistoryConflicts(result.conflicts);
      })
      .catch((err) => {
        if (cancelled) return;
        setHistoryConflicts([]);
        setHistoryCheckError(
          err instanceof Error
            ? err.message
            : 'Failed to check microchip history',
        );
      })
      .finally(() => {
        if (!cancelled) setHistoryCheckBusy(false);
      });

    void productionsApi
      .lookupContracts(lines.map((line) => line.contract))
      .then((hits) => {
        if (!cancelled) setProductionHits(hits);
      })
      .catch(() => {
        if (!cancelled) setProductionHits([]);
      })
      .finally(() => {
        if (!cancelled) setProductionLookupBusy(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    api,
    productionsApi,
    chipIssueReport.hasBlockingIssues,
    editBatch?.id,
    lines,
    open,
    step,
  ]);

  const productionHitByKey = useMemo(() => {
    const map = new Map<string, SonarwaProductionsLookupHit>();
    for (const hit of productionHits) {
      if (!map.has(hit.contractKey)) map.set(hit.contractKey, hit);
    }
    return map;
  }, [productionHits]);

  const productionMatchCount = useMemo(() => {
    const keys = new Set(
      lines
        .map((line) => normalizeContractKey(line.contract))
        .filter(Boolean),
    );
    let matched = 0;
    for (const key of keys) {
      if (productionHitByKey.has(key)) matched += 1;
    }
    return { matched, total: keys.size };
  }, [lines, productionHitByKey]);

  const totalCompanyCommission = useMemo(
    () => lines.reduce((sum, l) => sum + l.companyCommission, 0),
    [lines],
  );

  const totalVetCommission = useMemo(
    () => lines.reduce((sum, l) => sum + l.vetCommission, 0),
    [lines],
  );

  const totalNetPremium = useMemo(
    () => lines.reduce((sum, l) => sum + l.netPremium, 0),
    [lines],
  );

  const previewEntries = useMemo(() => {
    const entries = lines.map((line, rowIndex) => ({ line, rowIndex }));
    const isProblem = (rowIndex: number) => {
      if (chipIssueReport.issueRowIndexes.has(rowIndex)) return true;
      if (prodDateIssueReport.issueRowIndexes.has(rowIndex)) return true;
      const chip = normalizeMicrochip(lines[rowIndex]?.microchipNumber);
      return Boolean(chip && historyConflictByChip.has(chip));
    };
    if (
      !chipIssueReport.hasBlockingIssues &&
      !prodDateIssueReport.hasBlockingIssues &&
      !hasHistoryConflicts
    ) {
      return entries.slice(0, 20);
    }
    // Prefer showing every problem row when chips block submit.
    const issueRows = entries.filter((entry) => isProblem(entry.rowIndex));
    const extras = entries
      .filter((entry) => !isProblem(entry.rowIndex))
      .slice(0, Math.max(0, 20 - issueRows.length));
    return [...issueRows, ...extras];
  }, [
    lines,
    chipIssueReport,
    prodDateIssueReport,
    hasHistoryConflicts,
    historyConflictByChip,
  ]);
  const chipIssueByRow = useMemo(() => {
    const map = new Map<number, typeof chipIssueReport.issues>();
    for (const issue of chipIssueReport.issues) {
      const list = map.get(issue.rowIndex) ?? [];
      list.push(issue);
      map.set(issue.rowIndex, list);
    }
    return map;
  }, [chipIssueReport.issues]);

  if (!open) return null;

  async function handleDownloadTemplate(language: ClaimFormLanguage) {
    setTemplateBusy(language);
    try {
      await downloadCommissionClaimForm(language);
      showToast('Request form downloaded', 'success');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Failed to download request form',
        'error',
      );
    } finally {
      setTemplateBusy(null);
    }
  }

  async function handleParseAndContinue() {
    if (!file) {
      showToast('Choose an Excel or CSV file first', 'error');
      return;
    }
    setIsParsing(true);
    try {
      const result = await parseCommissionSheet(file);
      setParseErrors(result.errors);
      setParseWarnings(result.warnings);
      setColumnMatches(result.columnMatches);
      setDetectedLanguage(result.detectedLanguage);
      setSheetLines(result.lines);
      if (result.errors.length) {
        showToast(result.errors[0], 'error');
        return;
      }
      if (!periodLabel.trim()) {
        if (result.periodLabel) setPeriodLabel(result.periodLabel);
      }
      setStep(3);
    } finally {
      setIsParsing(false);
    }
  }

  function selectExternalVet(vet: ExternalVet) {
    setSelectedExternalVetId(vet.id);
    setLinkedUserId(vet.linkedUserId);
    setPayee({
      name: vet.name,
      phoneNumber: vet.phoneNumber,
      district: vet.district ?? '',
      sector: vet.sector ?? '',
      commissionRequestDate:
        payee.commissionRequestDate || todayDateInputValue(),
      bankName: vet.bankName ?? '',
      bankAccountNumber: vet.bankAccountNumber ?? '',
    });
    setAssignMode('search');
  }

  function selectPlatformVet(hit: PlatformVetSearchHit) {
    setSelectedExternalVetId(null);
    setLinkedUserId(hit.userId);
    setPayee({
      name: hit.fullName,
      phoneNumber: hit.phoneNumber ?? '',
      district: '',
      sector: '',
      commissionRequestDate:
        payee.commissionRequestDate || todayDateInputValue(),
      bankName: hit.bankName ?? '',
      bankAccountNumber: hit.bankAccountNumber ?? '',
    });
    setAssignMode('new');
  }

  async function handleSubmit() {
    const replacingSheet = Boolean(file && lines.length);
    if (!isEdit && (!file || !lines.length)) {
      showToast('Upload and parse a commission sheet first', 'error');
      return;
    }
    if (isEdit && !lines.length) {
      showToast('This request has no lines to keep or replace', 'error');
      return;
    }
    if (chipIssueReport.hasBlockingIssues) {
      showToast(chipIssueReport.summaryMessage, 'error');
      return;
    }
    if (prodDateIssueReport.hasBlockingIssues) {
      showToast(prodDateIssueReport.summaryMessage, 'error');
      return;
    }
    if (historyCheckBusy) {
      showToast('Still checking microchip history…', 'info');
      return;
    }
    if (historyCheckError) {
      showToast(historyCheckError, 'error');
      return;
    }
    if (hasHistoryConflicts) {
      showToast(historyConflictsSummaryMessage(historyConflicts), 'error');
      return;
    }

    // Same value we validate and send — never omit / never NaN on update.
    const rate = effectiveCompanyCommissionPercent;
    if (rate < 0 || rate > 100) {
      showToast('Company commission % must be between 0 and 100', 'error');
      return;
    }
    if (!payeeFormComplete(payee, periodLabel)) {
      showToast(
        'Complete vet details: name, district, sector, phone, request date, and period',
        'error',
      );
      return;
    }

    setIsSubmitting(true);
    try {
      const payeePayload = {
        name: payee.name.trim(),
        phoneNumber: payee.phoneNumber.trim(),
        district: payee.district.trim(),
        sector: payee.sector.trim(),
        commissionRequestDate: payee.commissionRequestDate.trim(),
        bankName: payee.bankName?.trim() || undefined,
        bankAccountNumber: payee.bankAccountNumber?.trim() || undefined,
      };

      if (isEdit && editBatch) {
        await api.updateBatch(
          {
            batchId: editBatch.id,
            payee: payeePayload,
            periodLabel: periodLabel.trim(),
            companyCommissionPercent: rate,
            ...(replacingSheet && file
              ? {
                  sourceFileName: file.name,
                  sourceFile: file,
                  lines,
                }
              : {}),
          },
          editBatch,
        );
        showToast(
          replacingSheet
            ? 'Request updated — sheet replaced and line reviews reset.'
            : 'Request updated.',
          'success',
        );
        await new Promise((resolve) => setTimeout(resolve, 400));
        resetAndClose(true);
        return;
      }

      let externalVetId = selectedExternalVetId?.trim() || '';
      let payeeForBatch = payee;

      if (isSelfService && selfServiceProfile) {
        const mine = await api.resolveMyExternalVet(selfServiceProfile);
        externalVetId = mine.id;
        setSelectedExternalVetId(externalVetId);
        setLinkedUserId(selfServiceProfile.userId);
        payeeForBatch = {
          ...payee,
          name: mine.name || selfServiceProfile.fullName,
          phoneNumber:
            mine.phoneNumber ||
            selfServiceProfile.phoneNumber ||
            payee.phoneNumber,
          district:
            mine.district || selfServiceProfile.district || payee.district,
          sector: mine.sector || selfServiceProfile.sector || payee.sector,
          bankName: mine.bankName || selfServiceProfile.bankName || payee.bankName,
          bankAccountNumber:
            mine.bankAccountNumber ||
            selfServiceProfile.bankAccountNumber ||
            payee.bankAccountNumber,
        };
        setPayee(payeeForBatch);
      } else if (!externalVetId) {
        const created = await api.createExternalVet({
          name: payee.name,
          phoneNumber: payee.phoneNumber,
          district: payee.district || undefined,
          sector: payee.sector || undefined,
          bankName: payee.bankName || undefined,
          bankAccountNumber: payee.bankAccountNumber || undefined,
          linkedUserId,
        });
        externalVetId = created.id?.trim() || '';
        if (!externalVetId) {
          throw new Error(
            'External vet was created but no id was returned. Cannot create batch.',
          );
        }
        setSelectedExternalVetId(externalVetId);
      }

      if (!file) {
        throw new Error('The original request form file is required');
      }

      await api.createBatch({
        externalVetId,
        payee: {
          name: payeeForBatch.name.trim(),
          phoneNumber: payeeForBatch.phoneNumber.trim(),
          district: payeeForBatch.district.trim(),
          sector: payeeForBatch.sector.trim(),
          commissionRequestDate: payeeForBatch.commissionRequestDate.trim(),
          bankName: payeeForBatch.bankName?.trim() || undefined,
          bankAccountNumber:
            payeeForBatch.bankAccountNumber?.trim() || undefined,
        },
        periodLabel: periodLabel.trim(),
        sourceFileName: file.name,
        sourceFile: file,
        companyCommissionPercent: rate,
        lines,
      });

      showToast(
        isSelfService
          ? 'Commission request saved as draft. Submit it for SONARWA review from My Requests.'
          : 'Commission request saved as draft. Open it and submit for SONARWA review.',
        'success',
      );
      // Brief delay so the success toast can paint before the modal unmounts.
      await new Promise((resolve) => setTimeout(resolve, 400));
      resetAndClose(true);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to save request';
      showToast(message, 'error');
    } finally {
      setIsSubmitting(false);
    }
  }

  function resetAndClose(created: boolean) {
    onClose();
    if (created) onCreated();
  }

  const filteredRegistry = externalVets.filter((v) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      v.name.toLowerCase().includes(q) ||
      v.phoneNumber.includes(q) ||
      (v.bankAccountNumber ?? '').includes(q)
    );
  });

  const stepLabel =
    step === 1
      ? 'Vet payout details'
      : step === 2
        ? isEdit
          ? 'Sheet (optional replace)'
          : 'Upload commission lines'
        : isEdit
          ? 'Confirm & save'
          : 'Confirm & submit';

  const canKeepExistingSheet = isEdit && lines.length > 0 && !file;
  const previewColumns = commissionLineColumnsForAudience(
    isSelfService ? 'self_service' : 'admin',
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <ToastContainer />
      <div className="flex max-h-[90vh] w-full max-w-[min(96rem,96vw)] flex-col rounded-xl bg-white shadow-xl">
        <div className="border-b border-slate-200 px-5 py-4">
          <h2 className="text-lg font-semibold text-slate-900">
            {isEdit
              ? `Edit request${editBatch?.batchNumber ? ` · ${editBatch.batchNumber}` : ''}`
              : isSelfService
                ? 'New commission request'
                : 'New commission request batch'}
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Step {step} of 3 — {stepLabel}
          </p>
          <p className="mt-2 text-xs text-slate-500">
            {isEdit
              ? 'Update payee details and optionally replace the uploaded sheet. Replacing the sheet resets all line reviews.'
              : isSelfService
                ? 'Your payout profile is linked automatically. Confirm bank and location details, then upload your request form lines.'
                : `Vet payout details are entered in this form. The uploaded request form supplies the contract lines, and company commission is calculated from net premium × the rate you set (org default ${orgLivestockRate}%).`}
          </p>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          {step === 1 ? (
            <div className="space-y-4">
              {isEdit ? (
                <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
                  Payee registry is locked for this request. You can still update
                  payout details below.
                </p>
              ) : isSelfService ? (
                <p className="rounded-lg border border-cyan-200 bg-cyan-50 px-3 py-2 text-sm text-cyan-950">
                  Payee is locked to your verified veterinarian account. Confirm
                  the details below before uploading lines.
                </p>
              ) : (
              <>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant={assignMode === 'new' ? 'primary' : 'outline'}
                  size="sm"
                  onClick={() => {
                    setAssignMode('new');
                    setSelectedExternalVetId(null);
                    setLinkedUserId(undefined);
                  }}
                >
                  <UserPlus className="mr-1 h-3.5 w-3.5" />
                  New external vet
                </Button>
                <Button
                  variant={assignMode === 'search' ? 'primary' : 'outline'}
                  size="sm"
                  onClick={() => setAssignMode('search')}
                >
                  <Search className="mr-1 h-3.5 w-3.5" />
                  Search existing
                </Button>
              </div>

              {assignMode === 'search' ? (
                <>
                  <input
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                    placeholder="Search by name, phone, email…"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                  />
                  <div className="grid gap-3 md:grid-cols-2">
                    <div>
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                          External registry
                        </p>
                        {isLoadingVets ? (
                          <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                            <Loader2 className="h-3 w-3 animate-spin" />
                            Loading
                          </span>
                        ) : (
                          <span className="text-[11px] text-slate-400">
                            {filteredRegistry.length} unique
                          </span>
                        )}
                      </div>
                      <div className="max-h-48 space-y-1 overflow-y-auto rounded-md border border-slate-200 p-1.5">
                        {isLoadingVets ? (
                          <div className="flex items-center justify-center gap-2 px-2 py-8 text-xs text-slate-500">
                            <Loader2 className="h-4 w-4 animate-spin" />
                            Fetching external vets…
                          </div>
                        ) : (
                          <>
                            {filteredRegistry.map((vet) => (
                              <button
                                key={vet.id}
                                type="button"
                                onClick={() => selectExternalVet(vet)}
                                className={`block w-full rounded-md px-3 py-2 text-left text-sm transition-colors ${
                                  selectedExternalVetId === vet.id
                                    ? 'bg-sky-50 ring-1 ring-sky-300'
                                    : 'hover:bg-slate-50'
                                }`}
                              >
                                <div className="font-medium text-slate-900">
                                  {vet.name}
                                </div>
                                <div className="text-xs text-slate-500">
                                  {vet.phoneNumber}
                                  {vet.bankName ? ` · ${vet.bankName}` : ''}
                                </div>
                              </button>
                            ))}
                            {!filteredRegistry.length ? (
                              <p className="px-2 py-3 text-xs text-slate-500">
                                No registry matches
                              </p>
                            ) : null}
                          </>
                        )}
                      </div>
                    </div>
                    <div>
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                          Platform vets
                        </p>
                        {isSearchingPlatform ? (
                          <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                            <Loader2 className="h-3 w-3 animate-spin" />
                            Searching
                          </span>
                        ) : null}
                      </div>
                      <div className="max-h-48 space-y-1 overflow-y-auto rounded-md border border-slate-200 p-1.5">
                        {isSearchingPlatform && !platformHits.length ? (
                          <div className="flex items-center justify-center gap-2 px-2 py-8 text-xs text-slate-500">
                            <Loader2 className="h-4 w-4 animate-spin" />
                            Searching platform vets…
                          </div>
                        ) : (
                          <>
                            {platformHits.map((hit) => (
                              <button
                                key={hit.userId}
                                type="button"
                                onClick={() => selectPlatformVet(hit)}
                                className="block w-full rounded-md px-3 py-2 text-left text-sm transition-colors hover:bg-slate-50"
                              >
                                <div className="font-medium text-slate-900">
                                  {hit.fullName}
                                </div>
                                <div className="text-xs text-slate-500">
                                  {hit.phoneNumber || '—'} · {hit.email || '—'}
                                </div>
                              </button>
                            ))}
                            {!platformHits.length && !isSearchingPlatform ? (
                              <p className="px-2 py-3 text-xs text-slate-500">
                                {searchQuery.trim()
                                  ? 'No platform matches'
                                  : 'Type to search platform vets'}
                              </p>
                            ) : null}
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                </>
              ) : null}
              </>
              )}

              <VetPayeeFields
                payee={payee}
                onChange={setPayee}
                periodLabel={periodLabel}
                onPeriodLabelChange={setPeriodLabel}
              />
            </div>
          ) : null}

          {step === 2 ? (
            <div className="space-y-4">
              {isEdit && lines.length > 0 ? (
                <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950">
                  Current sheet has {lines.length} line
                  {lines.length === 1 ? '' : 's'}
                  {editBatch?.sourceFileName
                    ? ` (${editBatch.sourceFileName})`
                    : ''}
                  . Upload a new file only if you need to replace it — that
                  resets all line reviews.
                </p>
              ) : null}
              <div className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 lg:flex-row lg:items-center lg:justify-between">
                <div className="flex items-start gap-3">
                  <FileSpreadsheet className="mt-0.5 h-5 w-5 shrink-0 text-slate-500" />
                  <div>
                    <p className="text-sm font-medium text-slate-800">
                      Official livestock commission request form
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Upload the filled request form in Kinyarwanda or English.
                      Only the table under section 2 (&ldquo;URUTONDE
                      RW&rsquo;AMATUNGO&rdquo; / &ldquo;LIST OF
                      CONTRACTS&rdquo;) is read, up to the TOTAL / IGITERANYO
                      row — the identification and signature blocks are ignored.
                      Empty rows are skipped, and company commission is
                      calculated from the rate below.
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 flex-wrap gap-2">
                  <Button
                    size="sm"
                    onClick={() => void handleDownloadTemplate('rw')}
                    disabled={templateBusy != null}
                  >
                    {templateBusy === 'rw' ? (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    ) : (
                      <Download className="mr-2 h-4 w-4" />
                    )}
                    Ifishi (Kinyarwanda)
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => void handleDownloadTemplate('en')}
                    disabled={templateBusy != null}
                  >
                    {templateBusy === 'en' ? (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    ) : (
                      <Download className="mr-2 h-4 w-4" />
                    )}
                    English form
                  </Button>
                </div>
              </div>

              {!isSelfService ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="text-xs font-medium text-slate-600">
                      Company commission %{' '}
                      <span className="font-normal text-slate-400">
                        (of net premium)
                      </span>
                    </label>
                    <div className="relative mt-1">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step={0.1}
                        className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 pr-8 text-sm"
                        value={companyCommissionPercent}
                        onChange={(e) => {
                          const next = Number(e.target.value);
                          setCompanyCommissionPercent(
                            Number.isFinite(next) ? next : 0,
                          );
                        }}
                      />
                      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-slate-400">
                        %
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      Prefills from org default ({orgLivestockRate}%). Each
                      line&apos;s company commission = net premium × this rate.
                    </p>
                  </div>
                </div>
              ) : null}

              <label className="flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-slate-300 bg-white px-6 py-10 hover:border-slate-400">
                <Upload className="mb-2 h-8 w-8 text-slate-400" />
                <span className="text-sm font-medium text-slate-700">
                  {file ? file.name : 'Choose .xlsx, .xls, or .csv'}
                </span>
                <span className="mt-1 text-xs text-slate-500">
                  Lines for {payee.name || 'selected vet'}
                </span>
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  className="hidden"
                  onChange={(e) => {
                    setFile(e.target.files?.[0] ?? null);
                    setParseErrors([]);
                    setSheetLines([]);
                  }}
                />
              </label>

              {parseErrors.length ? (
                <ul className="rounded-md bg-rose-50 px-3 py-2 text-sm text-rose-700">
                  {parseErrors.map((e) => (
                    <li key={e}>{e}</li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}

          {step === 3 ? (
            <div className="space-y-4">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm">
                <p className="font-semibold text-slate-800">Vet (from form)</p>
                <p className="mt-1">
                  <strong>{payee.name}</strong> · {payee.phoneNumber}
                </p>
                <p className="text-slate-600">
                  {[payee.district, payee.sector]
                    .map((v) => (v ?? '').trim())
                    .filter(Boolean)
                    .join(' · ') || '—'}
                  {payee.commissionRequestDate
                    ? ` · Request ${payee.commissionRequestDate}`
                    : ''}
                </p>
                {((payee.bankName ?? '').trim() ||
                  (payee.bankAccountNumber ?? '').trim()) && (
                  <p>
                    {[payee.bankName, payee.bankAccountNumber]
                      .map((v) => (v ?? '').trim())
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                )}
                <p className="mt-1 text-slate-600">
                  Period <strong>{periodLabel || '—'}</strong>
                </p>
                <p className="mt-3 font-semibold text-slate-800">
                  {isSelfService ? 'Sheet & vet commission' : 'Sheet & company commission'}
                </p>
                <p className="mt-1">
                  {file?.name ?? editBatch?.sourceFileName ?? 'Existing sheet'} ·{' '}
                  {lines.length} lines
                  {!isSelfService ? (
                    <>
                      {' '}
                      · rate{' '}
                      <strong>{effectiveCompanyCommissionPercent}%</strong>
                    </>
                  ) : null}
                  {periodLabel ? ` · ${periodLabel}` : ''}
                </p>
                <p className="mt-1 text-slate-600">
                  Net premium {formatRwf(totalNetPremium)} · Vet commission{' '}
                  <strong>{formatRwf(totalVetCommission)}</strong>
                  {!isSelfService ? (
                    <>
                      {' '}
                      · Company commission{' '}
                      <strong>{formatRwf(totalCompanyCommission)}</strong>
                    </>
                  ) : null}
                </p>
                {!isSelfService ? (
                  <div className="mt-3 max-w-xs">
                    <label className="text-xs font-medium text-slate-600">
                      Adjust company commission %
                    </label>
                    <div className="relative mt-1">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step={0.1}
                        className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 pr-8 text-sm"
                        value={companyCommissionPercent}
                        onChange={(e) => {
                          const next = Number(e.target.value);
                          setCompanyCommissionPercent(
                            Number.isFinite(next) ? next : 0,
                          );
                        }}
                      />
                      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-slate-400">
                        %
                      </span>
                    </div>
                  </div>
                ) : null}
              </div>
              {columnMatches.length ? (
                <div className="rounded-lg border border-slate-200 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-slate-800">
                      Detected columns
                    </p>
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                      {detectedLanguage === 'rw'
                        ? 'Kinyarwanda form'
                        : detectedLanguage === 'en'
                          ? 'English form'
                          : 'Custom headers'}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    Every column below is stored in English regardless of the
                    uploaded language.
                  </p>
                  <ul className="mt-3 grid gap-1.5 sm:grid-cols-2">
                    {columnMatches.map((match) => (
                      <li
                        key={match.field}
                        className="flex flex-wrap items-baseline gap-x-1.5 text-xs"
                      >
                        <span className="text-slate-500">
                          {match.sourceHeader.replace(/\s+/g, ' ').trim() ||
                            '(blank header)'}
                        </span>
                        <span className="text-slate-400">→</span>
                        <span className="font-medium text-slate-800">
                          {match.label}
                        </span>
                        {match.method !== 'exact' ? (
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-medium uppercase ${
                              match.method === 'position'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-sky-100 text-sky-800'
                            }`}
                          >
                            {match.method === 'position'
                              ? 'by position'
                              : 'close match'}
                          </span>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {parseWarnings.length ? (
                <ul className="space-y-1 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">
                  {parseWarnings.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
              ) : null}

              {chipIssueReport.hasBlockingIssues ? (
                <div className="space-y-2 rounded-md border border-rose-200 bg-rose-50 px-3 py-3 text-sm text-rose-900">
                  <p className="font-semibold">{chipIssueReport.summaryMessage}</p>
                  <p className="text-xs text-rose-800">
                    Remove duplicate tags from the spreadsheet (or fill missing
                    chips), then re-upload. Submit stays blocked until every row
                    has a unique microchip / tag.
                  </p>
                  <ul className="max-h-40 space-y-1 overflow-auto text-xs">
                    {chipIssueReport.issues.map((issue) => (
                      <li key={`${issue.code}-${issue.rowIndex}`}>
                        <span className="font-medium uppercase tracking-wide">
                          {issue.code === 'DUPLICATE_IN_BATCH'
                            ? 'Duplicate'
                            : 'Missing'}
                        </span>
                        {' · '}
                        {issue.message}
                        {issue.contract ? ` · contract ${issue.contract}` : ''}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {prodDateIssueReport.hasBlockingIssues ? (
                <div className="space-y-2 rounded-md border border-rose-200 bg-rose-50 px-3 py-3 text-sm text-rose-900">
                  <p className="font-semibold">
                    {prodDateIssueReport.summaryMessage}
                  </p>
                  <p className="text-xs text-rose-800">
                    Fill a production date on every claim line. The effective
                    date is the cover start and is not used as the production
                    month.
                  </p>
                  <ul className="max-h-40 space-y-1 overflow-auto text-xs">
                    {prodDateIssueReport.issues.map((issue) => (
                      <li key={`${issue.code}-${issue.rowIndex}`}>
                        <span className="font-medium uppercase tracking-wide">
                          {issue.code === 'INVALID_PROD_DATE'
                            ? 'Unreadable'
                            : 'Missing'}
                        </span>
                        {' · '}
                        {issue.message}
                        {issue.contract ? ` · contract ${issue.contract}` : ''}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {historyCheckBusy || productionLookupBusy ? (
                <p className="flex items-center gap-2 text-sm text-slate-600">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {historyCheckBusy
                    ? 'Checking microchips against prior claims…'
                    : 'Looking up contracts in SONARWA productions…'}
                </p>
              ) : null}
              {!productionLookupBusy && lines.length > 0 ? (
                <div className="rounded-md border border-sky-200 bg-sky-50 px-3 py-3 text-sm text-sky-950">
                  <p className="font-semibold">
                    SONARWA productions match · {productionMatchCount.matched} /{' '}
                    {productionMatchCount.total} unique contracts
                  </p>
                  <p className="mt-0.5 text-xs text-sky-900/80">
                    Hint only — a match never auto-approves a line. Current-month
                    claims often appear before the SONARWA file is imported.
                  </p>
                </div>
              ) : null}
              {historyCheckError ? (
                <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                  {historyCheckError}
                </p>
              ) : null}
              {hasHistoryConflicts ? (
                <div className="space-y-2 rounded-md border border-rose-200 bg-rose-50 px-3 py-3 text-sm text-rose-900">
                  <p className="font-semibold">
                    {historyConflictsSummaryMessage(historyConflicts)}
                  </p>
                  <p className="text-xs text-rose-800">
                    A second claim on the same chip is blocked while prior cover
                    is still inside the 1-year term (or not yet expired). After
                    expiry / ≥ 1 year, renewal is allowed.
                  </p>
                  <ul className="max-h-40 space-y-1 overflow-auto text-xs">
                    {historyConflicts.map((conflict) => (
                      <li key={`${conflict.microchipNormalized}-${conflict.conflictingLineId}`}>
                        <span className="font-medium uppercase tracking-wide">
                          Active policy
                        </span>
                        {' · '}
                        {conflict.message}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              <div className="overflow-hidden rounded-xl border border-slate-200 shadow-sm">
                <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50/90 px-4 py-2.5">
                  <div>
                    <p className="text-sm font-semibold text-slate-800">
                      Commission lines preview
                    </p>
                    <p className="text-xs text-slate-500">
                      Showing {previewEntries.length} of {lines.length} row
                      {lines.length === 1 ? '' : 's'}
                    </p>
                  </div>
                </div>
                <div className="max-h-[28rem] overflow-auto">
                  <table className="min-w-max w-full border-separate border-spacing-0 text-left text-[12px]">
                    <thead className="sticky top-0 z-10">
                      <tr>
                        {previewColumns.map((key) => (
                          <th
                            key={key}
                            className="whitespace-nowrap border-b border-slate-200 bg-white px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500"
                          >
                            {COMMISSION_LINE_COLUMN_LABELS[key]}
                          </th>
                        ))}
                        {chipIssueReport.hasBlockingIssues ||
                        hasHistoryConflicts ? (
                          <th className="whitespace-nowrap border-b border-slate-200 bg-white px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-rose-700">
                            Chip check
                          </th>
                        ) : null}
                      </tr>
                    </thead>
                    <tbody>
                      {previewEntries.map(({ line, rowIndex }, idx) => {
                        const rowIssues = chipIssueByRow.get(rowIndex) ?? [];
                        const historyHit = historyConflictByChip.get(
                          normalizeMicrochip(line.microchipNumber),
                        );
                        const hasProdDateIssue =
                          prodDateIssueReport.issueRowIndexes.has(rowIndex);
                        const hasIssue =
                          rowIssues.length > 0 ||
                          hasProdDateIssue ||
                          Boolean(historyHit);
                        const chipLabel = rowIssues.some(
                          (i) => i.code === 'DUPLICATE_IN_BATCH',
                        )
                          ? 'Duplicate in batch'
                          : rowIssues.some((i) => i.code === 'MISSING_MICROCHIP')
                            ? 'Missing chip'
                            : historyHit
                              ? 'Active policy conflict'
                              : null;
                        return (
                          <tr
                            key={`${line.contract}-${line.clientId}-${rowIndex}`}
                            className={
                              hasIssue
                                ? 'bg-rose-50/90'
                                : idx % 2 === 0
                                  ? 'bg-white'
                                  : 'bg-slate-50/70'
                            }
                          >
                            {previewColumns.map((key) => {
                              const productionHit =
                                key === 'contract'
                                  ? productionHitByKey.get(
                                      normalizeContractKey(line.contract),
                                    )
                                  : undefined;
                              return (
                              <td
                                key={key}
                                className={`whitespace-nowrap border-b border-slate-100 px-3 py-2 text-slate-800 ${
                                  PREVIEW_MONO_KEYS.has(key)
                                    ? 'font-mono text-[11px] tracking-tight'
                                    : ''
                                } ${
                                  PREVIEW_MONEY_KEYS.has(key)
                                    ? 'text-right font-medium tabular-nums'
                                    : ''
                                } ${
                                  key === 'microchipNumber' && hasIssue
                                    ? 'font-semibold text-rose-800'
                                    : ''
                                } ${
                                  key === 'prodDate' && hasProdDateIssue
                                    ? 'font-semibold text-rose-800'
                                    : ''
                                }`}
                              >
                                <div className="flex flex-col gap-0.5">
                                  <span>
                                    {formatCommissionLineCell(line, key) || '—'}
                                  </span>
                                  {key === 'contract' ? (
                                    productionHit ? (
                                      <span className="text-[10px] font-medium text-sky-700">
                                        Found in SONARWA productions (
                                        {productionsPeriodLabel(
                                          productionHit.periodYear,
                                          productionHit.periodMonth,
                                        )}
                                        )
                                      </span>
                                    ) : (
                                      <span className="text-[10px] font-medium text-slate-400">
                                        Not in imported productions yet
                                      </span>
                                    )
                                  ) : null}
                                </div>
                              </td>
                              );
                            })}
                            {chipIssueReport.hasBlockingIssues ||
                            hasHistoryConflicts ? (
                              <td className="whitespace-nowrap border-b border-slate-100 px-3 py-2">
                                {chipLabel ? (
                                  <span className="inline-flex rounded-md bg-rose-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-rose-800">
                                    {chipLabel}
                                  </span>
                                ) : (
                                  <span className="text-[10px] uppercase tracking-wide text-emerald-700">
                                    OK
                                  </span>
                                )}
                              </td>
                            ) : null}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                {lines.length > previewEntries.length ? (
                  <p className="border-t border-slate-200 bg-slate-50 px-4 py-2 text-xs text-slate-500">
                    Showing {previewEntries.length} of {lines.length} rows
                    {chipIssueReport.hasBlockingIssues || hasHistoryConflicts
                      ? ' (problem rows listed first)'
                      : ' — all rows are included when you save'}
                    .
                  </p>
                ) : null}
              </div>
            </div>
          ) : null}
        </div>

        <div className="flex items-center justify-between border-t border-slate-200 px-5 py-4">
          <Button
            variant="outline"
            onClick={() => {
              if (step === 1) resetAndClose(false);
              else setStep((s) => (s === 3 ? 2 : 1));
            }}
            disabled={isSubmitting}
          >
            {step === 1 ? 'Cancel' : 'Back'}
          </Button>
          {step === 1 ? (
            <Button
              onClick={() => setStep(2)}
              disabled={!payeeFormComplete(payee, periodLabel)}
            >
              {isEdit ? 'Continue' : 'Continue to upload'}
            </Button>
          ) : null}
          {step === 2 ? (
            <div className="flex flex-wrap items-center justify-end gap-2">
              {canKeepExistingSheet ? (
                <Button
                  variant="outline"
                  onClick={() => setStep(3)}
                  disabled={isParsing}
                >
                  Keep existing sheet
                </Button>
              ) : null}
              <Button
                onClick={() => void handleParseAndContinue()}
                disabled={isParsing || !file}
              >
                {isParsing ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : null}
                {isEdit ? 'Parse & replace' : 'Parse & review'}
              </Button>
            </div>
          ) : null}
          {step === 3 ? (
            <Button
              onClick={() => void handleSubmit()}
              disabled={isSubmitting || chipGateBlocked}
              title={
                chipIssueReport.hasBlockingIssues
                  ? chipIssueReport.summaryMessage
                  : prodDateIssueReport.hasBlockingIssues
                    ? prodDateIssueReport.summaryMessage
                    : hasHistoryConflicts
                      ? historyConflictsSummaryMessage(historyConflicts)
                      : historyCheckError || undefined
              }
            >
              {isSubmitting ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : null}
              {isEdit ? 'Save changes' : 'Submit for review'}
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
