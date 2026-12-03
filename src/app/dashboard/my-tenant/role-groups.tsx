'use client';

import { useId, useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import { Input } from '@/components/ui/input';
import type { AssignableRole } from '@/hooks/use-dashboard-api';

// Role pickers grouped by the service a role belongs to (its catalogue scope), with a shared group
// for cross-service job roles, a select-all per group and one search box across every role.

const SCOPE_LABELS: Record<string, string> = {
  pos: 'POS', inventory: 'Inventory', treasury: 'Books', ordering: 'Online ordering', logistics: 'Logistics',
  hospital: 'Hospital', library: 'Library', maskani: 'Maskani', projects: 'Projects', erp: 'ERP',
  hadia: 'Hadia', digitika: 'Digitika', marketflow: 'MarketFlow', isp: 'ISP billing', truload: 'TruLoad',
};

/** The group a scope belongs to: its service, or the shared group for platform and empty scopes. */
export const SHARED_GROUP = 'shared';
export const OTHER_GROUP = 'other';

export function scopeGroup(scope: string | undefined): string {
  const s = (scope ?? '').trim().toLowerCase();
  return !s || s === 'platform' ? SHARED_GROUP : s;
}

export function groupLabel(group: string): string {
  if (group === SHARED_GROUP) return 'Shared / common';
  if (group === OTHER_GROUP) return 'Other roles they hold';
  return SCOPE_LABELS[group] ?? group.charAt(0).toUpperCase() + group.slice(1);
}

export interface RoleOption {
  code: string;
  label: string;
  description?: string;
  group: string;
}

/**
 * Groups the choices: catalogue roles by scope, and codes the catalogue does not list (a service's own
 * role the member already holds) under "Other roles they hold". Shared first, then services by name,
 * other last.
 */
export function groupRoleOptions(choices: string[], roles: AssignableRole[], label: (code: string) => string) {
  const byCode = new Map(roles.map((r) => [r.role_code, r]));
  const groups = new Map<string, RoleOption[]>();
  for (const code of choices) {
    const def = byCode.get(code);
    const group = def ? scopeGroup(def.scope) : OTHER_GROUP;
    const list = groups.get(group) ?? [];
    list.push({ code, label: label(code), description: def?.description, group });
    groups.set(group, list);
  }
  const rank = (g: string) => (g === SHARED_GROUP ? 0 : g === OTHER_GROUP ? 2 : 1);
  return Array.from(groups.entries())
    .sort(([a], [b]) => rank(a) - rank(b) || groupLabel(a).localeCompare(groupLabel(b)))
    .map(([group, options]) => ({ group, options: options.sort((x, y) => x.label.localeCompare(y.label)) }));
}

/** A search box plus role checkboxes grouped by service, each group with a select-all. */
export function GroupedRolePicker({
  choices,
  roles,
  picked,
  onChange,
  label,
}: {
  choices: string[];
  roles: AssignableRole[];
  picked: string[];
  onChange: (next: string[]) => void;
  label: (code: string) => string;
}) {
  const searchId = useId();
  const [query, setQuery] = useState('');
  const groups = useMemo(() => groupRoleOptions(choices, roles, label), [choices, roles, label]);
  const q = query.trim().toLowerCase();
  const visible = useMemo(
    () =>
      groups
        .map(({ group, options }) => ({
          group,
          options: q
            ? options.filter((o) => o.label.toLowerCase().includes(q) || o.code.toLowerCase().includes(q) || groupLabel(group).toLowerCase().includes(q))
            : options,
        }))
        .filter((g) => g.options.length > 0),
    [groups, q],
  );

  const toggle = (code: string) =>
    onChange(picked.includes(code) ? picked.filter((r) => r !== code) : [...picked, code]);

  const setGroup = (codes: string[], on: boolean) =>
    onChange(on ? Array.from(new Set([...picked, ...codes])) : picked.filter((r) => !codes.includes(r)));

  return (
    <div className="space-y-4">
      <div className="relative">
        <label htmlFor={searchId} className="sr-only">Search roles</label>
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" aria-hidden />
        <Input
          id={searchId}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search roles or services…"
          className="h-11 pl-9 pr-9 rounded-2xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
        />
        {query && (
          <button type="button" onClick={() => setQuery('')} aria-label="Clear search"
            className="absolute right-2 top-1/2 -translate-y-1/2 h-8 w-8 flex items-center justify-center rounded-full text-slate-400 hover:text-slate-600">
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
      {visible.length === 0 && <p className="text-sm text-slate-500 dark:text-slate-400">No role matches “{query}”.</p>}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {visible.map(({ group, options }) => {
          const codes = options.map((o) => o.code);
          const held = codes.filter((c) => picked.includes(c)).length;
          const all = held === codes.length;
          return (
            <fieldset key={group} className="rounded-2xl border border-slate-200 dark:border-slate-700 p-4">
              <legend className="sr-only">{groupLabel(group)}</legend>
              <div className="flex items-center justify-between gap-3 mb-3">
                <h4 className="text-xs font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">
                  {groupLabel(group)}
                  <span className="ml-2 font-medium normal-case tracking-normal text-slate-400">{held}/{codes.length}</span>
                </h4>
                <label className="flex items-center gap-2 min-h-11 text-xs font-semibold text-primary cursor-pointer">
                  <input
                    type="checkbox"
                    checked={all}
                    ref={(el) => { if (el) el.indeterminate = held > 0 && !all; }}
                    onChange={() => setGroup(codes, !all)}
                    aria-label={`Select every ${groupLabel(group)} role`}
                  />
                  Select all
                </label>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4">
                {options.map((o) => (
                  <label key={o.code} className="flex items-start gap-3 min-h-11 py-1.5 text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
                    <input type="checkbox" className="mt-1" checked={picked.includes(o.code)} onChange={() => toggle(o.code)} />
                    <span>
                      {o.label}
                      {o.description && o.description !== o.code && (
                        <span className="block text-xs text-slate-400 line-clamp-2">{o.description}</span>
                      )}
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          );
        })}
      </div>
    </div>
  );
}
