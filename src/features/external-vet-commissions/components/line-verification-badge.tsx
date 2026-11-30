import {
  LINE_VERIFICATION_STATUS_LABELS,
  type LineVerificationStatus,
} from '../domain';

const TONE: Record<LineVerificationStatus, string> = {
  UNVERIFIED: 'bg-amber-100 text-amber-900',
  VERIFIED_IN_SONARWA: 'bg-emerald-100 text-emerald-900',
  NOT_FOUND: 'bg-slate-200 text-slate-800',
  FRAUD_SUSPECT: 'bg-rose-100 text-rose-900',
};

export function LineVerificationBadge({
  status,
}: {
  status: LineVerificationStatus;
}) {
  return (
    <span
      className={`inline-flex rounded-md px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${TONE[status]}`}
    >
      {LINE_VERIFICATION_STATUS_LABELS[status]}
    </span>
  );
}
