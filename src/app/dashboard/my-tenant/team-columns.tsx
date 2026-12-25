'use client';

import type { DataTableColumn } from '@bengo-hub/shared-ui-lib/data-table';
import type { TenantMember } from '@/hooks/use-dashboard-api';
import { Button } from '@/components/ui/button';
import { AppWindow, Ban, CheckCircle2, KeyRound, Lock, MapPin, Trash2, UserCog } from 'lucide-react';
import type { TenantOutlet } from './shared';
import { serviceLabel } from '@/lib/service-labels';

export interface TeamColumnCallbacks {
  outlets: TenantOutlet[];
  onStatusChange: (m: TenantMember, status: string) => void;
  onAssignOutlet: (m: TenantMember) => void;
  onSetPin: (m: TenantMember) => void;
  onRoles: (m: TenantMember) => void;
  onServices: (m: TenantMember) => void;
  onResetPassword: (m: TenantMember) => void;
  onRemove: (userId: string) => void;
}

export function buildTeamColumns(cb: TeamColumnCallbacks): DataTableColumn<TenantMember>[] {
  return [
    {
      key: 'member',
      header: 'Member',
      primary: true,
      render: (m) => (
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-primary to-rose-400 flex items-center justify-center text-white font-bold text-xs shrink-0">
            {(m.name ?? m.email ?? '?').charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0">
            <p className="font-bold text-slate-900 dark:text-white text-sm truncate">{m.name ?? m.email}</p>
            {m.name && m.email && <p className="text-xs text-slate-400 truncate">{m.email}</p>}
            <div className="flex items-center gap-2 mt-0.5 flex-wrap">
              <p className="text-xs text-slate-400 capitalize">{m.status}</p>
              {(m.outlet_ids?.length || m.outlet_id) && cb.outlets.length > 0 && (
                <span className="flex items-center gap-1 text-xs font-medium text-primary/80">
                  <MapPin className="h-2.5 w-2.5" />
                  {(m.outlet_ids?.length ? m.outlet_ids : [m.outlet_id])
                    .map((id) => cb.outlets.find((o) => o.id === id)?.name ?? 'Outlet')
                    .join(', ')}
                </span>
              )}
            </div>
          </div>
        </div>
      ),
    },
    {
      key: 'roles',
      header: 'Roles',
      hideBelow: 'sm',
      mobileHidden: true,
      render: (m) => (
        <div className="flex items-center gap-2 flex-wrap">
          {m.roles.map((r) => (
            <span key={r} className="text-xs font-bold px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 capitalize">
              {r.replace(/_/g, ' ')}
            </span>
          ))}
        </div>
      ),
    },
    {
      key: 'services',
      header: 'Services',
      hideBelow: 'md',
      mobileHidden: true,
      render: (m) =>
        m.effective_services ? (
          <div className="flex items-center gap-1.5 flex-wrap">
            {m.effective_services.length === 0 ? (
              <span className="text-xs text-slate-400">None</span>
            ) : (
              m.effective_services.map((s) => (
                <span key={s} className="text-xs font-medium px-2 py-0.5 rounded-full bg-primary/10 text-primary">
                  {serviceLabel(s)}
                </span>
              ))
            )}
          </div>
        ) : (
          <span className="text-xs text-slate-400">-</span>
        ),
    },
    {
      key: 'actions',
      header: '',
      align: 'right',
      exportable: false,
      mobileAction: true,
      render: (m) => (
        <div className="flex items-center justify-end gap-2 flex-wrap">
          {m.status === 'active' ? (
            <Button variant="outline" size="sm"
              className="h-8 px-3 rounded-xl text-xs font-bold gap-1.5 border-amber-300 text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-500/10"
              onClick={() => cb.onStatusChange(m, 'suspended')}>
              <Ban className="h-3 w-3" /> Suspend
            </Button>
          ) : (
            <Button variant="outline" size="sm"
              className="h-8 px-3 rounded-xl text-xs font-bold gap-1.5 border-emerald-300 text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-500/10"
              onClick={() => cb.onStatusChange(m, 'active')}>
              <CheckCircle2 className="h-3 w-3" /> Activate
            </Button>
          )}
          {cb.outlets.length > 0 && (
            <Button variant="outline" size="sm"
              className="h-8 px-3 rounded-xl text-xs font-bold gap-1.5 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800"
              onClick={() => cb.onAssignOutlet(m)}>
              <MapPin className="h-3 w-3" /> Outlet
            </Button>
          )}
          <Button variant="outline" size="sm"
            className="h-8 px-3 rounded-xl text-xs font-bold gap-1.5 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800"
            onClick={() => cb.onRoles(m)}>
            <UserCog className="h-3 w-3" /> Roles
          </Button>
          <Button variant="outline" size="sm"
            className="h-8 px-3 rounded-xl text-xs font-bold gap-1.5 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800"
            onClick={() => cb.onServices(m)}>
            <AppWindow className="h-3 w-3" /> Services
          </Button>
          <Button variant="outline" size="sm"
            className="h-8 px-3 rounded-xl text-xs font-bold gap-1.5 border-primary/30 text-primary hover:bg-primary/10"
            onClick={() => cb.onSetPin(m)}>
            <KeyRound className="h-3 w-3" /> Set PIN
          </Button>
          <Button variant="outline" size="icon"
            className="h-8 w-8 rounded-xl border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800"
            title="Reset password"
            onClick={() => cb.onResetPassword(m)}>
            <Lock className="h-3.5 w-3.5" />
          </Button>
          <Button variant="ghost" size="icon"
            className="h-8 w-8 text-rose-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10 rounded-xl"
            onClick={() => cb.onRemove(m.user_id)}>
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      ),
    },
  ];
}
