// A platform owner merges one business (the source) into another as one more of its outlets.
// auth-api runs the dry run, moves the account and then waits for each service's own step.
// API: /api/v1/admin/tenants/{source}/merge (see auth-api docs/superpowers/specs/2026-12-19-tenant-merge-design.md).

export type MergeTenantRef = { id: string; slug: string; name: string };

export type MergeOutletMove = {
  source_outlet_id: string;
  source_code: string;
  source_hq: boolean;
  code: string;
  code_changed: boolean;
  name: string;
  sender: string;
};

export type MergePersonMove = {
  user_id: string;
  email: string;
  action: 'join' | 'gain_outlet';
  source_roles: string[];
  target_roles?: string[];
  role_lower: boolean;
  admin_limited: boolean;
};

export type MergeAccountCounts = {
  apps: number;
  oauth_clients: number;
  integration_configs: number;
  domains: number;
  integrations_kept: string[] | null;
};

export type MergePlanCheck = {
  plan_code?: string;
  exempt: boolean;
  limit: number;
  target_outlets: number;
  adding: number;
  room: boolean;
};

export type MergeTaxPINCheck = { source: 'on_file' | 'missing'; target: 'on_file' | 'missing'; match: boolean };

export type MergeServiceScope = { name: string; subscribed: boolean; ticked: boolean; rows?: number };

export type MergeBlocker = { code: string; message: string };

export type MergeReport = {
  source: MergeTenantRef;
  target: MergeTenantRef;
  outlets: MergeOutletMove[] | null;
  people: MergePersonMove[] | null;
  account: MergeAccountCounts;
  plan: MergePlanCheck;
  tax_pin: MergeTaxPINCheck;
  services: MergeServiceScope[] | null;
  steps: string[] | null;
  blockers: MergeBlocker[] | null;
  can_merge: boolean;
};

export type MergeStatus =
  | 'requested'
  | 'moving_account'
  | 'waiting_services'
  | 'completed'
  | 'needs_attention'
  | 'cancelled';

export type MergeStepState = {
  status: 'pending' | 'running' | 'done' | 'failed';
  attempts: number;
  rows?: number;
  last_error?: string;
  updated_at: string;
};

export type TenantMerge = {
  id: string;
  source_tenant_id: string;
  target_tenant_id: string;
  status: MergeStatus;
  services?: string[];
  steps?: Record<string, MergeStepState>;
  /** The dry run the merge ran on, as it stood when the owner confirmed. */
  report?: MergeReport;
  last_error?: string;
  created_at: string;
  updated_at: string;
  completed_at?: string;
};

export const mergeBase = (sourceId: string) => `/api/v1/admin/tenants/${sourceId}/merge`;

/** The dry run URL. The server ticks only the services named, so none named means none ticked. */
export function previewURL(sourceId: string, into: string, services?: string[]): string {
  const q = new URLSearchParams({ into: into.trim() });
  if (services && services.length > 0) q.set('services', services.join(','));
  return `${mergeBase(sourceId)}/preview?${q.toString()}`;
}

/** The services whose history the owner left ticked in a report. */
export function tickedServices(report: MergeReport): string[] {
  return (report.services ?? []).filter((s) => s.ticked).map((s) => s.name);
}

/** The first ticks: every service the source uses, so its history moves unless the owner unticks it. */
export function defaultTicks(report: MergeReport): string[] {
  return (report.services ?? []).filter((s) => s.subscribed).map((s) => s.name);
}

/** Same rule as the server: the source's slug, ignoring case and surrounding spaces. */
export function confirmMatches(typed: string, slug: string): boolean {
  return typed.trim().toLowerCase() === slug.trim().toLowerCase() && slug.trim() !== '';
}

const RUNNING: MergeStatus[] = ['requested', 'moving_account', 'waiting_services'];

/** A merge still moving: the dialog polls it and offers no new merge. */
export function isMergeRunning(m?: TenantMerge | null): boolean {
  return !!m && RUNNING.includes(m.status);
}

/** A merge that ended or stopped: done, waiting on the owner, or running. Cancelled ones allow a new one. */
export function blocksNewMerge(m?: TenantMerge | null): boolean {
  return !!m && m.status !== 'cancelled';
}

export const MERGE_STATUS_LABEL: Record<MergeStatus, string> = {
  requested: 'Starting',
  moving_account: 'Moving the account',
  waiting_services: 'Waiting for services',
  completed: 'Merged',
  needs_attention: 'Needs attention',
  cancelled: 'Cancelled',
};

export type MergeStepRow = { service: string; state: MergeStepState };

/** Each service's step in the order the merge listed them, then any others by name. */
export function stepRows(m: TenantMerge): MergeStepRow[] {
  const steps = m.steps ?? {};
  const order = [...(m.services ?? []).filter((s) => s in steps)];
  for (const name of Object.keys(steps).sort()) if (!order.includes(name)) order.push(name);
  return order.map((service) => ({ service, state: steps[service] }));
}

/** Only a failed step of a merge that needs attention can be asked again. */
export function canRetry(m: TenantMerge, service: string): boolean {
  return m.status === 'needs_attention' && m.steps?.[service]?.status === 'failed';
}

type APIError = { response?: { status?: number; data?: { code?: string; error?: string; details?: { report?: MergeReport } } } };

/** The report a refused start sent back (409 merge_blocked), so the dialog can show what blocks it. */
export function blockedReport(err: unknown): MergeReport | null {
  const data = (err as APIError)?.response?.data;
  return data?.code === 'merge_blocked' && data.details?.report ? data.details.report : null;
}

/** The tax PIN line of the dry run. The PINs themselves are never sent, only whether they match. */
export function taxPINLine(r: Pick<MergeReport, 'tax_pin' | 'source' | 'target'>): string {
  const missing = [r.tax_pin.source === 'missing' && r.source.name, r.tax_pin.target === 'missing' && r.target.name].filter(Boolean);
  if (missing.length > 0) return `none on file for ${missing.join(' and ')}.`;
  return r.tax_pin.match ? 'both on file and the same.' : 'the two businesses have different PINs.';
}

/** Words for a failed merge call, from auth-api's error code. */
export function mergeErrorMessage(err: unknown): string {
  const res = (err as APIError)?.response;
  switch (res?.data?.code) {
    case 'merge_blocked':
      return 'The merge cannot start yet. Clear the blockers listed below first.';
    case 'confirm_mismatch':
      return 'Type the slug of the business being merged, exactly as shown.';
    case 'step_not_failed':
      return 'Only a failed step of a merge that needs attention can be retried.';
    case 'not_found':
      return res.data.error || 'Business not found.';
    case 'merge_unavailable':
      return 'Merges are not available on this server yet.';
    case 'forbidden':
      return 'Only a platform owner can merge businesses.';
  }
  return res?.data?.error || 'Something went wrong. Try again.';
}
