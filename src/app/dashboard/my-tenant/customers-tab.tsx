'use client';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/use-toast';
import { useRemoveTenantMember, useTenantMembers, type TenantMember } from '@/hooks/use-dashboard-api';
import { DataTable, type DataTableColumn } from '@bengo-hub/shared-ui-lib/data-table';
import { useDebouncedValue } from '@bengo-hub/shared-ui-lib/search';
import { Search, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { serviceLabel } from '@/lib/service-labels';

// Customers: memberships whose roles are all customer roles (auth-api CUSTOMER_ROLES), such as a
// storefront's customers, a school's students and parents, or a firm's portal clients. They join
// through the services' own sign-up, so this list is read-only apart from removing someone. The
// gates are the Team list's: auth.users.view to see it, auth.users.delete to remove.

function apiErrorMessage(err: unknown, fallback: string): string {
  const data = (err as { response?: { data?: { error?: string; message?: string } } })?.response?.data;
  return data?.error ?? data?.message ?? fallback;
}

function joinedOn(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '-' : d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

export function CustomersTab({ tenantId }: { tenantId: string }) {
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const canRemove = hasPermission('auth.users.delete');
  const [page, setPage] = useState(1);
  const LIMIT = 20;
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search.trim());
  const [statusFilter, setStatusFilter] = useState('');
  useEffect(() => { setPage(1); }, [debouncedSearch, statusFilter]);

  const { data, isLoading, isError } = useTenantMembers(tenantId, true, {
    page,
    limit: LIMIT,
    search: debouncedSearch,
    status: statusFilter,
    kind: 'customer',
  });
  const customers = data?.data ?? [];
  const total = data?.total ?? 0;
  const removeMember = useRemoveTenantMember(tenantId);

  const handleRemove = async (m: TenantMember) => {
    if (!confirm(`Remove ${m.name ?? m.email} from this organisation?`)) return;
    try {
      await removeMember.mutateAsync(m.user_id);
      toast({ title: 'Customer removed' });
    } catch (err: unknown) {
      toast({ title: apiErrorMessage(err, 'Failed to remove customer'), variant: 'destructive' });
    }
  };

  const columns = useMemo<DataTableColumn<TenantMember>[]>(
    () => [
      {
        key: 'customer',
        header: 'Name',
        primary: true,
        render: (m) => (
          <div className="min-w-0">
            <p className="font-bold text-slate-900 dark:text-white text-sm truncate">{m.name ?? m.email}</p>
            {m.name && m.email && <p className="text-xs text-slate-400 truncate">{m.email}</p>}
          </div>
        ),
      },
      {
        key: 'email',
        header: 'Email',
        hideBelow: 'md',
        mobileHidden: true,
        render: (m) => <span className="text-sm text-slate-600 dark:text-slate-300 break-all">{m.email ?? '-'}</span>,
      },
      {
        key: 'roles',
        header: 'Roles',
        hideBelow: 'sm',
        render: (m) => (
          <div className="flex items-center gap-1.5 flex-wrap">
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
        header: 'Service',
        hideBelow: 'lg',
        mobileHidden: true,
        render: (m) =>
          m.effective_services?.length ? (
            <span className="text-xs text-slate-500">{m.effective_services.map(serviceLabel).join(', ')}</span>
          ) : (
            <span className="text-xs text-slate-400">-</span>
          ),
      },
      {
        key: 'joined',
        header: 'Joined',
        hideBelow: 'md',
        render: (m) => <span className="text-sm text-slate-500">{joinedOn(m.created_at)}</span>,
      },
      {
        key: 'status',
        header: 'Status',
        render: (m) => <span className="text-xs font-semibold capitalize text-slate-500">{m.status}</span>,
      },
      {
        key: 'actions',
        header: '',
        align: 'right',
        exportable: false,
        mobileAction: true,
        render: (m) =>
          canRemove ? (
            <Button variant="ghost" size="icon" aria-label={`Remove ${m.name ?? m.email}`} title="Remove"
              className="h-9 w-9 text-rose-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10 rounded-xl"
              onClick={() => handleRemove(m)}>
              <Trash2 className="h-4 w-4" />
            </Button>
          ) : null,
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [canRemove],
  );

  return (
    <section className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
        <div>
          <h2 className="text-xl font-black text-slate-900 dark:text-white">Customers</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            People your services serve: customers, students, parents and portal clients. They join through each service&apos;s own sign-up and are not part of your team.
          </p>
        </div>
        <span className="text-sm text-slate-400 font-medium">{total} customer{total !== 1 ? 's' : ''}</span>
      </div>
      {isError ? (
        <p className="text-sm text-slate-500 dark:text-slate-400">You do not have permission to view customers here. Ask an organisation admin.</p>
      ) : (
        <DataTable
          columns={columns}
          rows={customers}
          rowKey={(m) => m.user_id}
          loading={isLoading}
          emptyText="No customers yet."
          storageKey="my-tenant-customers-col-prefs"
          page={page}
          totalPages={Math.max(1, Math.ceil(total / LIMIT))}
          onPageChange={setPage}
          total={total}
          toolbar={
            <div className="flex flex-col sm:flex-row gap-3 w-full">
              <div className="relative flex-1 min-w-[160px]">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" aria-hidden />
                <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by name or email…"
                  aria-label="Search customers"
                  className="h-11 pl-9 rounded-2xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800" />
                {search && (
                  <button type="button" onClick={() => setSearch('')} aria-label="Clear search"
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600">
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
              <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Filter by status"
                className="h-11 px-4 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-medium w-full sm:w-40">
                <option value="">All Statuses</option>
                <option value="active">Active</option>
                <option value="suspended">Suspended</option>
                <option value="deactivated">Deactivated</option>
              </select>
            </div>
          }
        />
      )}
    </section>
  );
}
