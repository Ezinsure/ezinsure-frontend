import {
  LayoutDashboard,
  FileText,
  HelpCircle,
  UserCircle,
  Stethoscope,
  ClipboardList,
  RefreshCw,
  UserRoundSearch,
  CalendarRange,
  Factory,
} from 'lucide-react';
import type { NavGroup } from '@/shared/navigation/types';

const base = '/finance/livestock';

/**
 * Livestock finance sidebar.
 *
 * Finance = money flow (vets → SONARWA → bank).
 * Operations = underwriting / commissions tooling that feeds the ledger.
 */
export const livestockFinanceNavigation: NavGroup[] = [
  {
    label: 'Finance',
    items: [
      { href: `${base}/overview`, label: 'Overview', icon: LayoutDashboard },
    ],
  },
  {
    label: 'Operations',
    items: [
      { href: `${base}/applications`, label: 'Applications', icon: FileText },
      { href: `${base}/renewals`, label: 'Renewals', icon: RefreshCw },
      { href: `${base}/commission-review`, label: 'Admin Review', icon: ClipboardList },
      { href: `${base}/vet-analytics`, label: 'Vet performance', icon: Stethoscope },
      {
        href: `${base}/external-vets`,
        label: 'Commission Requests',
        icon: UserRoundSearch,
      },
      {
        href: `${base}/sonarwa-productions`,
        label: 'SONARWA productions',
        icon: Factory,
      },
      { href: `${base}/payment-cycles`, label: 'Payment Cycles', icon: CalendarRange },
    ],
  },
  {
    label: 'Account',
    items: [
      { href: `${base}/FAQ`, label: 'FAQ', icon: HelpCircle },
      { href: `${base}/profile`, label: 'Profile', icon: UserCircle },
    ],
  },
];
