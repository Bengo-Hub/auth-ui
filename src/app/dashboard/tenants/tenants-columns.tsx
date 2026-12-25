'use client';

import type { DataTableColumn } from '@bengo-hub/shared-ui-lib/data-table';
import type { Tenant } from '@/hooks/use-dashboard-api';
import { TenantMembersDialog } from '@/components/tenant/tenant-members-dialog';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  ArrowRight,
  Building2,
  Edit,
  GitMerge,
  Globe,
  Link as LinkIcon,
  Loader2,
  MoreVertical,
  Settings,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { formatDate as formatInUserZone } from '@/lib/user-timezone';

const USE_CASE_LABELS: Record<string, string> = {
  ordering: 'Food Ordering',
  pos: 'Point of Sale',
  weighbridge: 'Weighbridge / TruLoad',
  isp: 'ISP Billing',
  erp: 'ERP',
  // Auto-created by the developer-portal approval pipeline (see auth-api's
  // autoProvisionExternalDeveloper) for an external dev/API partner with no real
  // tenant — labeled distinctly so it doesn't get mistaken for a paying customer org.
  developer_external: 'Developer / API Partner',
  axle_load_enforcement: 'Axle Load Enforcement',
  other: 'Other',
};

const STATUS_CLS: Record<string, string> = {
  active: 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400',
  suspended: 'bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-400',
  inactive: 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400',
  merged: 'bg-sky-100 dark:bg-sky-500/20 text-sky-700 dark:text-sky-400',
};

function formatDate(d: string) {
  return formatInUserZone(d, undefined, { locale: 'en-US', year: 'numeric', month: 'short', day: 'numeric' });
}

export interface TenantColumnCallbacks {
  onSwitch: (tenant: Tenant) => void;
  onEdit: (tenant: Tenant) => void;
  onDelete: (tenant: Tenant) => void;
  onProvisionRedirects: (tenant: Tenant) => void;
  /** Opens the tenant's custom domains (platform owners connect domains for a tenant). */
  onDomains: (tenant: Tenant) => void;
  /** Opens the tenant's MFA policy (platform owners only). */
  onMfaPolicy: (tenant: Tenant) => void;
  /** Opens the merge of this business into another, or the merge already under way. Platform owners only. */
  onMerge?: (tenant: Tenant) => void;
  /** useProvisionTenantOAuthRedirects() is a single shared mutation (not per-row),
   * so — matching the pre-conversion behavior exactly — every row's menu item
   * disables/spins together while any provision-redirects call is in flight. */
  provisionPending: boolean;
}

export function buildTenantColumns(cb: TenantColumnCallbacks): DataTableColumn<Tenant>[] {
  return [
    {
      key: 'organization',
      header: 'Organization',
      primary: true,
      sortable: true,
      filterable: true,
      accessor: (t) => t.name,
      render: (t) => (
        <div className="min-w-0">
          <div className="font-bold flex items-center gap-2 truncate">
            <Building2 className="h-4 w-4 text-slate-400 shrink-0" />
            {t.name}
            {t.use_case === 'developer_external' && (
              <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-sky-100 dark:bg-sky-500/20 text-sky-700 dark:text-sky-400 shrink-0">
                Developer
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 mt-0.5 text-xs min-w-0">
            <span className="text-muted-foreground font-mono shrink-0">{t.id.slice(0, 8)}...</span>
            <span className="w-1 h-1 rounded-full bg-slate-300 dark:bg-slate-700 shrink-0" />
            {/* truncate (not wrap) so a hyphenated slug never breaks mid-word when this
                column gets squeezed narrow next to the actions column on mobile. */}
            <span className="text-primary font-semibold truncate">{t.slug}</span>
          </div>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      hideBelow: 'sm',
      sortable: true,
      filterable: true,
      accessor: (t) => t.status,
      render: (t) => (
        <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${STATUS_CLS[t.status] ?? 'bg-slate-100 dark:bg-slate-800 text-slate-500'}`}>
          {t.status}
        </span>
      ),
    },
    {
      key: 'use_case',
      header: 'Use Case',
      hideBelow: 'md',
      filterable: true,
      accessor: (t) => t.use_case ?? '',
      render: (t) => (t.use_case ? (USE_CASE_LABELS[t.use_case] ?? t.use_case) : <span className="text-muted-foreground">—</span>),
    },
    {
      key: 'contact_email',
      header: 'Contact',
      hideBelow: 'lg',
      accessor: (t) => t.contact_email ?? '',
      cellClassName: 'text-sm text-muted-foreground',
      render: (t) => t.contact_email || <span className="text-muted-foreground">—</span>,
    },
    {
      key: 'created_at',
      header: 'Created',
      hideBelow: 'lg',
      sortable: true,
      accessor: (t) => t.created_at,
      cellClassName: 'text-sm text-muted-foreground whitespace-nowrap',
      render: (t) => formatDate(t.created_at),
    },
    {
      key: 'actions',
      header: '',
      align: 'right',
      exportable: false,
      mobileAction: true,
      // Icon-only on mobile (shrink-0 slot in the DataTable's mobile card view, alongside
      // the primary org-name/slug column) — 4 full text+icon buttons there squeezed that
      // column down to almost nothing / wrapped across lines. Full icon+label from sm up.
      render: (t) => (
        <div className="flex items-center justify-end gap-1 sm:gap-1.5 flex-wrap">
          <TenantMembersDialog tenantId={t.id} tenantName={t.name} />
          <Button variant="outline" size="sm" className="h-9 w-9 p-0 sm:h-9 sm:w-auto sm:px-3 rounded-xl font-bold">
            <Settings className="h-3.5 w-3.5 sm:mr-1.5 text-slate-400" />
            <span className="hidden sm:inline">Dashboard</span>
          </Button>
          <Button size="sm" onClick={() => cb.onSwitch(t)} className="h-9 w-9 p-0 sm:h-9 sm:w-auto sm:px-3 rounded-xl bg-slate-900 dark:bg-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-100 text-white font-bold">
            <span className="hidden sm:inline">Switch</span> <ArrowRight className="h-3.5 w-3.5 sm:ml-1.5" />
          </Button>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="h-8 w-8 rounded-xl">
                <MoreVertical className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56 p-2 rounded-2xl shadow-2xl">
              <DropdownMenuItem onClick={() => cb.onEdit(t)} className="rounded-xl p-3 cursor-pointer">
                <Edit className="h-4 w-4 mr-2" /> Edit Details
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => cb.onProvisionRedirects(t)}
                disabled={cb.provisionPending}
                className="rounded-xl p-3 cursor-pointer"
              >
                {cb.provisionPending ? (
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                ) : (
                  <LinkIcon className="h-4 w-4 mr-2" />
                )}
                Provision OAuth Redirects
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => cb.onDomains(t)} className="rounded-xl p-3 cursor-pointer">
                <Globe className="h-4 w-4 mr-2" /> Custom Domains
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => cb.onMfaPolicy(t)} className="rounded-xl p-3 cursor-pointer">
                <ShieldCheck className="h-4 w-4 mr-2" /> Sign-in Security
              </DropdownMenuItem>
              {cb.onMerge && (
                <DropdownMenuItem onClick={() => cb.onMerge?.(t)} className="rounded-xl p-3 cursor-pointer">
                  <GitMerge className="h-4 w-4 mr-2" /> {t.status === 'merged' ? 'Merge Progress' : 'Merge into another business'}
                </DropdownMenuItem>
              )}
              <DropdownMenuItem onClick={() => cb.onDelete(t)} className="rounded-xl p-3 cursor-pointer text-rose-600 focus:text-rose-600 focus:bg-rose-50 dark:focus:bg-rose-900/20">
                <Trash2 className="h-4 w-4 mr-2" /> Delete Organization
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      ),
    },
  ];
}
