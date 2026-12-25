'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, ArrowLeft, Building2, CheckCircle2, Clock, Loader2, RotateCw, Users } from 'lucide-react';
import { SearchInput, useDebouncedSearch } from '@bengo-hub/shared-ui-lib/search';
import api from '@/lib/api-client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { tenantKeys, useTenantsPage, type Tenant } from '@/hooks/use-dashboard-api';
import { serviceLabel } from '@/lib/service-labels';
import { formatDateTime } from '@/lib/user-timezone';
import {
  blockedReport,
  blocksNewMerge,
  canRetry,
  confirmMatches,
  defaultTicks,
  isMergeRunning,
  MERGE_STATUS_LABEL,
  mergeBase,
  mergeErrorMessage,
  previewURL,
  stepRows,
  taxPINLine,
  tickedServices,
  type MergeReport,
  type MergeStepState,
  type TenantMerge,
} from '@/lib/tenant-merge';

// Merging a business into another, for platform owners: pick the parent, read the dry run, tick
// the services whose history moves, type the slug to confirm, then follow each service's step.

const mergeKey = (sourceId: string) => ['tenant-merge', sourceId];

export function MergeTenantDialog({ tenant, open, onOpenChange }: { tenant: Tenant; open: boolean; onOpenChange: (open: boolean) => void }) {
  const qc = useQueryClient();
  const status = useQuery({
    queryKey: mergeKey(tenant.id),
    enabled: open,
    queryFn: async () => {
      try {
        return (await api.get<TenantMerge>(mergeBase(tenant.id))).data;
      } catch (err: any) {
        // No merge of this business yet.
        if (err?.response?.status === 404) return null;
        throw err;
      }
    },
    refetchInterval: (q) => (isMergeRunning(q.state.data) ? 4000 : false),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl rounded-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-xl font-bold">Merge {tenant.name} into another business</DialogTitle>
          <DialogDescription>
            {tenant.name} becomes one more outlet of the business you pick. Its people and sign-in apps move there, and so
            does the history of each service you tick. Nothing changes until you confirm.
          </DialogDescription>
        </DialogHeader>
        {status.isLoading ? (
          <Waiting text="Checking for an earlier merge..." />
        ) : status.isError ? (
          <ErrorLine text={mergeErrorMessage(status.error)} />
        ) : status.data && blocksNewMerge(status.data) ? (
          <MergeProgress merge={status.data} sourceId={tenant.id} />
        ) : (
          <MergeSetup
            source={tenant}
            onStarted={(m) => {
              qc.setQueryData(mergeKey(tenant.id), m);
              qc.invalidateQueries({ queryKey: tenantKeys.all() });
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function MergeSetup({ source, onStarted }: { source: Tenant; onStarted: (m: TenantMerge) => void }) {
  const [target, setTarget] = useState<Tenant | null>(null);
  if (!target) return <PickParent source={source} onPick={setTarget} />;
  return <MergeReview source={source} target={target} onBack={() => setTarget(null)} onStarted={onStarted} />;
}

function PickParent({ source, onPick }: { source: Tenant; onPick: (t: Tenant) => void }) {
  const search = useDebouncedSearch();
  const results = useTenantsPage({ page: 1, limit: 8, search: search.term });
  const options = (results.data?.data ?? []).filter((t) => t.id !== source.id && t.status !== 'merged');
  return (
    <div className="space-y-4">
      <Label className="text-xs font-bold uppercase tracking-widest text-slate-500">Business to merge into</Label>
      <SearchInput search={search} busy={results.isFetching} placeholder="Search by name or slug..." autoFocus />
      {results.isError && <ErrorLine text="Businesses could not be loaded. Try again shortly." />}
      <ul className="space-y-2">
        {options.map((t) => (
          <li key={t.id}>
            <button
              type="button"
              onClick={() => onPick(t)}
              className="w-full flex items-center justify-between gap-3 px-4 py-3 rounded-2xl border border-slate-100 dark:border-slate-800 hover:border-primary text-left"
            >
              <span className="flex items-center gap-2 min-w-0">
                <Building2 className="h-4 w-4 text-slate-400 shrink-0" />
                <span className="font-semibold truncate">{t.name}</span>
                <span className="text-xs text-primary truncate">{t.slug}</span>
              </span>
              <span className="text-xs text-slate-500 shrink-0">Pick</span>
            </button>
          </li>
        ))}
      </ul>
      {!results.isLoading && options.length === 0 && (
        <p className="text-sm text-slate-500">{search.term ? `No other business matches "${search.term}".` : 'No other business to merge into.'}</p>
      )}
    </div>
  );
}

function MergeReview({ source, target, onBack, onStarted }: { source: Tenant; target: Tenant; onBack: () => void; onStarted: (m: TenantMerge) => void }) {
  const { toast } = useToast();
  // undefined until the first report, which supplies the default ticks.
  const [services, setServices] = useState<string[] | undefined>(undefined);
  const [confirm, setConfirm] = useState('');
  const [refused, setRefused] = useState<MergeReport | null>(null);

  const preview = useQuery({
    queryKey: ['tenant-merge-preview', source.id, target.id, services ?? null],
    queryFn: async () => (await api.get<MergeReport>(previewURL(source.id, target.id, services))).data,
    placeholderData: keepPreviousData,
  });

  useEffect(() => {
    if (services === undefined && preview.data) setServices(defaultTicks(preview.data));
  }, [services, preview.data]);

  const report = refused ?? preview.data;
  const ticked = report ? tickedServices(report) : [];

  const start = useMutation({
    mutationFn: async () =>
      (await api.post<{ merge: TenantMerge }>(mergeBase(source.id), { into: target.id, services: services ?? [], confirm_slug: confirm })).data
        .merge,
    onSuccess: (m) => {
      toast({ title: 'Merge started', description: `${source.name} is moving into ${target.name}. You can close this window.` });
      onStarted(m);
    },
    onError: (err) => {
      const blocked = blockedReport(err);
      if (blocked) setRefused(blocked);
      toast({ title: 'The merge did not start', description: mergeErrorMessage(err), variant: 'destructive' });
    },
  });

  const toggle = (name: string) => {
    setRefused(null);
    const now = new Set(services ?? ticked);
    if (now.has(name)) now.delete(name);
    else now.add(name);
    setServices(Array.from(now));
  };

  if (preview.isLoading || (services === undefined && !preview.isError)) return <Waiting text="Running the dry run..." />;
  if (preview.isError || !report) {
    return (
      <div className="space-y-4">
        <ErrorLine text={mergeErrorMessage(preview.error)} />
        <Button variant="outline" onClick={onBack} className="rounded-xl">
          <ArrowLeft className="h-4 w-4 mr-1" /> Pick another business
        </Button>
      </div>
    );
  }

  const blockers = report.blockers ?? [];
  const outlets = report.outlets ?? [];
  const people = report.people ?? [];
  const lower = people.filter((p) => p.role_lower);
  const limited = people.filter((p) => p.admin_limited);

  return (
    <div className="space-y-6">
      <button type="button" onClick={onBack} className="text-sm text-primary hover:underline flex items-center gap-1">
        <ArrowLeft className="h-3.5 w-3.5" /> {report.source.name} into {report.target.name}
      </button>

      {blockers.length > 0 && (
        <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-900/20 space-y-1">
          <p className="font-bold text-rose-700 dark:text-rose-400 text-sm">The merge cannot start yet</p>
          <ul className="list-disc pl-5 text-sm text-rose-700 dark:text-rose-400">
            {blockers.map((b) => (
              <li key={b.code}>{b.message}</li>
            ))}
          </ul>
        </div>
      )}

      <Section title={`Outlets ${report.source.name} becomes`}>
        <ul className="space-y-1 text-sm">
          {outlets.map((o) => (
            <li key={o.source_outlet_id}>
              <span className="font-semibold">{o.name}</span> <span className="font-mono text-xs">{o.code}</span>
              {o.code_changed && <span className="text-amber-700 dark:text-amber-400"> (was {o.source_code})</span>}
              <span className="text-slate-500"> · sends {o.sender === 'own' ? 'as itself' : `as ${report.target.name}`}</span>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="People">
        <p className="text-sm text-slate-600 dark:text-slate-400 flex items-center gap-2">
          <Users className="h-4 w-4" />
          {people.filter((p) => p.action === 'join').length} join {report.target.name},{' '}
          {people.filter((p) => p.action === 'gain_outlet').length} already there gain the outlet.
        </p>
        {limited.length > 0 && (
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Runs {report.source.name} today, joins as manager of its outlets only: {limited.map((p) => p.email).join(', ')}.
          </p>
        )}
        {lower.length > 0 && (
          <p className="text-sm text-amber-700 dark:text-amber-400 mt-1">
            A lower role in {report.target.name} than in {report.source.name} (raise by hand after the merge if needed):{' '}
            {lower.map((p) => p.email).join(', ')}.
          </p>
        )}
      </Section>

      <Section title="Sign-in and billing">
        <ul className="text-sm text-slate-600 dark:text-slate-400 space-y-1">
          <li>
            Re-pointed to {report.target.name}: {report.account.apps} apps, {report.account.oauth_clients} sign-in clients,{' '}
            {report.account.integration_configs} integrations, {report.account.domains} domains.
          </li>
          {(report.account.integrations_kept ?? []).length > 0 && (
            <li>{report.target.name} keeps its own: {(report.account.integrations_kept ?? []).join(', ')}.</li>
          )}
          <li>
            {report.source.name}&apos;s subscription closes; its agreements and credit balances move.{' '}
            {report.plan.exempt
              ? `${report.target.name} is not on a paid plan.`
              : `${report.target.name}'s plan${report.plan.plan_code ? ` (${report.plan.plan_code})` : ''}: ${report.plan.target_outlets} outlets, adding ${report.plan.adding}${report.plan.limit ? ` of ${report.plan.limit} allowed` : ''}.`}
          </li>
          <li>Tax PIN: {taxPINLine(report)}</li>
        </ul>
      </Section>

      <Section title="History to move">
        <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {(report.services ?? []).map((s) => (
            <li key={s.name}>
              <label
                className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-slate-100 dark:border-slate-800 text-sm ${
                  s.subscribed ? 'cursor-pointer' : 'opacity-60'
                }`}
              >
                <span className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-primary"
                    checked={s.ticked}
                    disabled={!s.subscribed || start.isPending}
                    onChange={() => toggle(s.name)}
                  />
                  {serviceLabel(s.name)}
                </span>
                {!s.subscribed && <span className="text-xs text-slate-400">Not used</span>}
                {s.rows !== undefined && <span className="text-xs text-slate-500">{s.rows} rows</span>}
              </label>
            </li>
          ))}
        </ul>
        <p className="text-xs text-slate-500 mt-2">
          An unticked service keeps its history with {report.source.name}. Each service still answers its own step.
        </p>
      </Section>

      <div className="space-y-2">
        <Label htmlFor="merge-confirm" className="text-xs font-bold uppercase tracking-widest text-slate-500">
          Type <span className="font-mono normal-case">{report.source.slug}</span> to confirm
        </Label>
        <Input
          id="merge-confirm"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          autoComplete="off"
          disabled={!report.can_merge || start.isPending}
          className="h-11 rounded-xl font-mono"
        />
      </div>

      <DialogFooter>
        <Button
          onClick={() => start.mutate()}
          disabled={!report.can_merge || !confirmMatches(confirm, report.source.slug) || start.isPending || preview.isFetching}
          className="h-11 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold"
        >
          {start.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
          Merge into {report.target.name}
        </Button>
      </DialogFooter>
    </div>
  );
}

function MergeProgress({ merge, sourceId }: { merge: TenantMerge; sourceId: string }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const report = merge.report;
  const retry = useMutation({
    mutationFn: async (service: string) =>
      (await api.post<TenantMerge>(`${mergeBase(sourceId)}/${merge.id}/retry?service=${encodeURIComponent(service)}`)).data,
    onSuccess: (m) => qc.setQueryData(mergeKey(sourceId), m),
    onError: (err) => toast({ title: 'Could not retry', description: mergeErrorMessage(err), variant: 'destructive' }),
  });
  const rows = stepRows(merge);
  const running = isMergeRunning(merge);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <span
          className={`px-2.5 py-1 rounded-full text-xs font-bold ${
            merge.status === 'completed'
              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-400'
              : merge.status === 'needs_attention'
                ? 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-400'
                : 'bg-sky-100 text-sky-700 dark:bg-sky-500/20 dark:text-sky-400'
          }`}
        >
          {running && <Loader2 className="inline h-3 w-3 mr-1 animate-spin" />}
          {MERGE_STATUS_LABEL[merge.status] ?? merge.status}
        </span>
        <span className="text-sm text-slate-600 dark:text-slate-400">
          {report ? `${report.source.name} into ${report.target.name}` : 'Merge'} · started {formatDateTime(merge.created_at)}
          {merge.completed_at ? ` · done ${formatDateTime(merge.completed_at)}` : ''}
        </span>
      </div>

      {merge.last_error && merge.status === 'needs_attention' && <ErrorLine text={merge.last_error} />}

      <ul className="space-y-2">
        {rows.map(({ service, state }) => (
          <li key={service} className="flex items-center justify-between gap-3 px-4 py-3 rounded-2xl border border-slate-100 dark:border-slate-800">
            <span className="flex items-center gap-2 min-w-0">
              <StepIcon state={state} />
              <span className="font-semibold">{serviceLabel(service)}</span>
              {state.rows ? <span className="text-xs text-slate-500">{state.rows} rows</span> : null}
              {state.last_error && <span className="text-xs text-rose-600 truncate" title={state.last_error}>{state.last_error}</span>}
            </span>
            {canRetry(merge, service) && (
              <Button size="sm" variant="outline" className="rounded-xl shrink-0" disabled={retry.isPending} onClick={() => retry.mutate(service)}>
                <RotateCw className="h-3.5 w-3.5 mr-1" /> Retry
              </Button>
            )}
          </li>
        ))}
      </ul>

      {merge.status === 'completed' && report && (report.outlets ?? []).length > 0 && (
        <p className="text-sm text-slate-600 dark:text-slate-400">
          An app built for {report.source.name} now signs in as {report.target.slug} with the outlet{' '}
          {(report.outlets ?? []).map((o) => o.code).join(', ')}.
        </p>
      )}
    </div>
  );
}

function StepIcon({ state }: { state: MergeStepState }) {
  if (state.status === 'done') return <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />;
  if (state.status === 'failed') return <AlertCircle className="h-4 w-4 text-rose-600 shrink-0" />;
  if (state.status === 'running') return <Loader2 className="h-4 w-4 text-sky-600 animate-spin shrink-0" />;
  return <Clock className="h-4 w-4 text-slate-400 shrink-0" />;
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-300 mb-2">{title}</h3>
      {children}
    </section>
  );
}

function Waiting({ text }: { text: string }) {
  return (
    <div className="flex items-center gap-2 text-slate-500 text-sm py-6">
      <Loader2 className="h-4 w-4 animate-spin" /> {text}
    </div>
  );
}

function ErrorLine({ text }: { text: string }) {
  return (
    <div className="flex items-start gap-2 text-sm text-rose-600">
      <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" /> <span>{text}</span>
    </div>
  );
}
