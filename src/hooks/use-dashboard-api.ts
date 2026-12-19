'use client';

import apiClient from '@/lib/api-client';
import { subscriptionApi, type ServiceSubscriptionsResult } from '@/lib/subscription-api';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

const STALE_MS = 5 * 60 * 1000;

// Service tags the tenant's plan covers (subscriptions entitled-services, via /api/entitled-services).
// Undefined until loaded or when the lookup fails, which shows every service in the app switcher;
// once known, the switcher marks the rest "Not in your plan". Exempt tenants cover every service.
export function useEntitledServiceTags(tenantId: string | undefined): string[] | undefined {
  const { data } = useQuery<string[] | null>({
    queryKey: ['entitled-service-tags', tenantId],
    queryFn: async () => {
      const res = await fetch(`/api/entitled-services?tenant_id=${encodeURIComponent(tenantId as string)}`);
      if (!res.ok) return null;
      const body = (await res.json()) as { services?: { service_tag: string; entitled: boolean }[] };
      return (body.services ?? []).filter((s) => s.entitled).map((s) => s.service_tag);
    },
    enabled: !!tenantId,
    staleTime: 2 * 60 * 1000,
  });
  return data ?? undefined;
}

// ── Subscriptions (per-service, from the pricing API) ──────────────────────────
// Shared by the Overview and Billing tabs so the "current plan" shown is always
// the same source of truth (#4).
export function useServiceSubscriptions(tenantId: string | undefined) {
  return useQuery<ServiceSubscriptionsResult | null>({
    queryKey: ['service-subscriptions', tenantId],
    queryFn: () => (tenantId ? subscriptionApi.getServiceSubscriptions(tenantId) : Promise.resolve(null)),
    enabled: !!tenantId,
    staleTime: 2 * 60 * 1000,
  });
}

// Derive a single "current active plan" label from the per-service subscription
// payload. Returns null when nothing is active.
export function deriveActivePlan(data: ServiceSubscriptionsResult | null | undefined): { name: string; status: string } | null {
  if (!data) return null;
  const sub = data.subscription;
  if (sub && (sub.status === 'ACTIVE' || sub.status === 'TRIAL')) {
    return { name: sub.plan_name || sub.plan_code, status: sub.status };
  }
  const activeService = (data.services ?? []).find((s) => s.status === 'ACTIVE' || s.status === 'TRIAL');
  if (activeService) {
    return { name: activeService.plan_name || activeService.plan_code || 'Active', status: activeService.status };
  }
  return null;
}

// ── Sessions ─────────────────────────────────────────────────────────────────

export interface Session {
  id: string;
  status: string;
  ip_address: string;
  user_agent: string;
  issued_at: string;
  expires_at: string;
  is_current: boolean;
}

export const sessionKeys = { all: () => ['auth', 'sessions'] as const };

export function useSessions() {
  return useQuery({
    queryKey: sessionKeys.all(),
    queryFn: async () => {
      const response = await apiClient.get<{ sessions: Session[] }>('/api/v1/auth/sessions');
      const data = (response as { data?: { sessions?: Session[] } }).data ?? (response as { sessions?: Session[] });
      return data?.sessions ?? [];
    },
    staleTime: STALE_MS,
  });
}

export function useRevokeSession() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (sessionId: string) =>
      apiClient.post('/api/v1/auth/sessions/revoke', { session_id: sessionId }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: sessionKeys.all() });
    },
  });
}

// ── Tenants ──────────────────────────────────────────────────────────────────

export interface Tenant {
  id: string;
  name: string;
  slug: string;
  status: string;
  use_case?: string;
  contact_email?: string;
  contact_phone?: string;
  subscription_plan?: string;
  hq_branch_name?: string;
  created_at: string;
  updated_at: string;
  metadata?: Record<string, any>;
}

export const tenantKeys = { all: () => ['admin', 'tenants'] as const };

// Unpaginated list for dropdowns/selectors (app-creation tenant picker, user
// tenant-assignment) that need to search/select across every tenant rather
// than a paged table. Backend default page size is 20 -- bumped to the
// backend's own MaxLimit (100) here so these pickers don't silently start
// dropping tenants once the platform passes 20, without pulling every
// dropdown consumer into full pagination. Still finite: a platform that
// grows past 100 tenants needs these converted to a real search-as-you-type
// combobox (the pattern already used elsewhere, e.g. supplier/vendor
// pickers) -- not attempted here since it touches 3 separate call sites'
// own UI, out of scope for the admin-table pagination bug this was found
// alongside.
export function useTenants() {
  return useQuery({
    queryKey: tenantKeys.all(),
    queryFn: async () => {
      const response = await apiClient.get('/api/v1/admin/tenants?limit=100');
      const body = (response as any).data;
      const items = body?.data ?? body ?? [];
      return Array.isArray(items) ? (items as Tenant[]) : [];
    },
    staleTime: STALE_MS,
  });
}

export interface TenantsPage {
  data: Tenant[];
  total: number;
  limit: number;
  page: number;
  hasMore: boolean;
}

// Real server pagination for the admin Organizations table. The backend
// already fully supports page/limit/search (pagination.Parse + a real
// Count()/Limit()/Offset() query) -- useTenants() above previously fetched
// with NO params at all and rendered whatever the default 20-row page
// happened to return as if it were the complete list, silently hiding
// anything beyond it with zero indication to the admin. Same bug class
// already fixed elsewhere in the platform (inventory/treasury list pages)
// for exactly this reason: it doesn't show up until the row count crosses
// the default limit, then quietly starts hiding real records.
export function useTenantsPage(params: { page?: number; limit?: number; search?: string } = {}) {
  const { page = 1, limit = 20, search = '' } = params;
  return useQuery({
    queryKey: [...tenantKeys.all(), { page, limit, search }] as const,
    queryFn: async ({ signal }) => {
      const qs = new URLSearchParams({ page: String(page), limit: String(limit) });
      if (search) qs.set('search', search);
      // The signal aborts this request when the search term changes before it returns.
      const response = await apiClient.get(`/api/v1/admin/tenants?${qs.toString()}`, { signal });
      const body = (response as any).data;
      const items = body?.data ?? body ?? [];
      return {
        data: Array.isArray(items) ? (items as Tenant[]) : [],
        total: body?.total ?? (Array.isArray(items) ? items.length : 0),
        limit: body?.limit ?? limit,
        page: body?.page ?? page,
        hasMore: body?.hasMore ?? false,
      } satisfies TenantsPage;
    },
    staleTime: STALE_MS,
    placeholderData: (prev) => prev,
  });
}

export function useCreateTenant() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: { name: string; slug: string; use_case?: string; contact_email?: string; metadata?: Record<string, any> }) => {
      const response = await apiClient.post('/api/v1/admin/tenants', payload);
      return (response as { data?: Tenant }).data ?? response;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: tenantKeys.all() });
    },
  });
}

export function useUpdateTenant() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...payload }: { id: string; name: string; slug: string; use_case?: string; contact_email?: string; metadata?: Record<string, any> }) => {
      const response = await apiClient.put(`/api/v1/admin/tenants/${id}`, payload);
      return (response as { data?: Tenant }).data ?? response;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: tenantKeys.all() });
    },
  });
}

export function useDeleteTenant() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const response = await apiClient.delete(`/api/v1/admin/tenants/${id}`);
      return (response as { data?: any }).data ?? response;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: tenantKeys.all() });
    },
  });
}

export const pendingTenantKeys = { all: () => ['admin', 'tenants', 'pending_approval'] as const };

// usePendingTenants lists self-registered organisations still awaiting platform-admin
// review (Tenant.status === "pending_approval") — kept as its own query key so approving/
// rejecting one doesn't need to invalidate (and briefly flash-empty) the main active-tenants
// table used by useTenants().
export function usePendingTenants() {
  return useQuery({
    queryKey: pendingTenantKeys.all(),
    queryFn: async () => {
      const response = await apiClient.get('/api/v1/admin/tenants?status=pending_approval');
      const body = (response as any).data;
      const items = body?.data ?? body ?? [];
      return Array.isArray(items) ? (items as Tenant[]) : [];
    },
    staleTime: STALE_MS,
  });
}

export function useApproveTenant() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const response = await apiClient.post(`/api/v1/admin/tenants/${id}/approve`, {});
      return (response as { data?: Tenant }).data ?? response;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: pendingTenantKeys.all() });
      queryClient.invalidateQueries({ queryKey: tenantKeys.all() });
    },
  });
}

export function useRejectTenant() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, reason }: { id: string; reason?: string }) => {
      const response = await apiClient.post(`/api/v1/admin/tenants/${id}/reject`, reason ? { reason } : {});
      return (response as { data?: Tenant }).data ?? response;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: pendingTenantKeys.all() });
    },
  });
}

export function useProvisionTenantOAuthRedirects() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (tenantId: string) => {
      const response = await apiClient.post(
        `/api/v1/admin/tenants/${tenantId}/provision-oauth-redirects`,
        {}
      );
      return (response as { data?: any }).data ?? response;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: oauthClientKeys.all() });
    },
  });
}

// Payment gateways are owned by treasury-api/ui; auth-ui no longer exposes gateway CRUD.

// ── Certified Reseller & Partner Program applications ───────────────────────────
// Admin approval queue for ResellerApplication (see reseller_handler.go, shipped 2026-08-23),
// mirroring usePendingTenants/useApproveTenant/useRejectTenant's shape above — same
// separate-query-key-so-approving-one-doesn't-flash-empty-the-list pattern — adapted for the
// multi-stage pending → kyb_pending → kyb_approved → agreement_pending → approved|rejected
// state machine (vs. tenant approval's simple pending/approved/rejected).

export interface ResellerApplication {
  id: string;
  business_name: string;
  contact_email: string;
  requested_tier: string;
  status: 'pending' | 'kyb_pending' | 'kyb_approved' | 'agreement_pending' | 'approved' | 'rejected';
  notes?: string;
  created_at: string;
  updated_at: string;
  tenant_id?: string;
  business_registration_no?: string;
  tax_pin?: string;
  contact_phone?: string;
  country?: string;
  kyb_reference?: string;
  kyb_result?: string;
  agreement_acceptance_id?: string;
}

const RESELLER_TERMINAL_STATUSES = new Set(['approved', 'rejected']);

export const resellerApplicationKeys = { all: () => ['admin', 'reseller_applications'] as const };

// useResellerApplications fetches every application (the backend's ?status= filter only
// accepts one exact value, not a set) — non-terminal filtering happens client-side via
// usePendingResellerApplications below.
export function useResellerApplications() {
  return useQuery({
    queryKey: resellerApplicationKeys.all(),
    queryFn: async () => {
      const response = await apiClient.get('/api/v1/admin/reseller/applications');
      const body = (response as any).data;
      const items = body?.applications ?? [];
      return Array.isArray(items) ? (items as ResellerApplication[]) : [];
    },
    staleTime: STALE_MS,
  });
}

// usePendingResellerApplications narrows to applications still awaiting some admin action —
// the direct analog of usePendingTenants, just spanning 4 non-terminal stages instead of 1.
export function usePendingResellerApplications() {
  const query = useResellerApplications();
  return {
    ...query,
    data: query.data?.filter((a) => !RESELLER_TERMINAL_STATUSES.has(a.status)),
  };
}

// useAdvanceResellerApplication moves an application to the next legal stage (or to
// "rejected" from any non-terminal stage) via the single generic PUT the backend exposes —
// unlike tenant approval's dedicated /approve and /reject endpoints, reseller applications
// have one endpoint and the target status is just a body field.
export function useAdvanceResellerApplication() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, status, notes }: { id: string; status: string; notes?: string }) => {
      const response = await apiClient.put(`/api/v1/admin/reseller/applications/${id}`, {
        status,
        ...(notes ? { notes } : {}),
      });
      return (response as { data?: ResellerApplication }).data ?? response;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: resellerApplicationKeys.all() });
    },
  });
}

// ── Tenant Member Management ─────────────────────────────────────────────────

export interface TenantMember {
  id: string;
  user_id: string;
  tenant_id: string;
  email?: string;
  name?: string;
  avatar_url?: string;
  roles: string[];
  status: string;
  outlet_id?: string;
  /** The outlets a manager is limited to; absent means tenant-wide or one home outlet. */
  outlet_ids?: string[];
  /** Services a tenant admin assigned; absent while the services follow the roles. */
  services?: string[];
  /** Services the member gets ("*" = every service); absent when it could not be decided. */
  effective_services?: string[];
  /**
   * staff, customer (every role a customer role, auth-api CUSTOMER_ROLES) or system (a
   * platform-management account, never a tenant's staff). Absent from an older auth-api.
   */
  kind?: MemberKind;
  /** system or person. */
  account_type?: AccountType;
  created_at: string;
  updated_at: string;
}

export type MemberKind = 'staff' | 'customer' | 'system';
export type AccountType = 'system' | 'person';

export interface MemberFilters {
  page?: number;
  limit?: number;
  search?: string;
  role?: string;
  status?: string;
  outlet_id?: string;
  /** Which members to list; absent lists every kind. */
  kind?: MemberKind | 'all';
}

export interface PaginatedMembers {
  data: TenantMember[];
  total: number;
  page: number;
  limit: number;
  hasMore: boolean;
}

interface AddTenantMemberPayload {
  user_id?: string;
  email?: string;
  roles: string[];
  outlet_id?: string;
  /** Limits a manager to these outlets; absent means tenant-wide. */
  outlet_ids?: string[];
  // Direct-add fields (#3): when email is not an existing account, the backend
  // creates it and returns a one-time temp_password.
  name?: string;
  phone?: string;
  pin?: string;
  service?: string;
}

export interface AddTenantMemberResult {
  id: string;
  user_id: string;
  tenant_id: string;
  roles: string[];
  status: string;
  outlet_id?: string;
  temp_password?: string;
}

export const tenantMemberKeys = (tenantId: string) => ({
  all: () => ['tenant-members', tenantId] as const,
  list: (filters?: MemberFilters) => [...tenantMemberKeys(tenantId).all(), filters ?? {}] as const,
});

export function useTenantMembers(
  tenantId: string | undefined,
  enabled = true,
  filters: MemberFilters = {}
) {
  const { page = 1, limit = 20, search = '', role = '', status = '', outlet_id = '', kind = '' } = filters;
  return useQuery({
    queryKey: tenantId ? tenantMemberKeys(tenantId).list(filters) : ['tenant-members'],
    queryFn: async (): Promise<PaginatedMembers> => {
      if (!tenantId) return { data: [], total: 0, page: 1, limit, hasMore: false };
      const params = new URLSearchParams();
      params.set('page', String(page));
      params.set('limit', String(limit));
      if (search) params.set('search', search);
      if (role) params.set('role', role);
      if (status) params.set('status', status);
      if (outlet_id) params.set('outlet_id', outlet_id);
      if (kind) params.set('kind', kind);
      const response = await apiClient.get(
        `/api/v1/admin/tenants/${tenantId}/members?${params.toString()}`
      );
      const raw = (response as { data?: unknown }).data ?? response;
      // Support both paginated { data, total, page, limit, hasMore } and legacy array
      if (raw && typeof raw === 'object' && 'data' in (raw as object)) {
        return raw as PaginatedMembers;
      }
      const arr = Array.isArray(raw) ? (raw as TenantMember[]) : [];
      return { data: arr, total: arr.length, page: 1, limit: arr.length, hasMore: false };
    },
    enabled: enabled && !!tenantId,
    staleTime: STALE_MS,
    placeholderData: (prev) => prev,
  });
}

/** One role the signed-in person may give in the organisation (auth-api anti-escalation rule). */
export interface AssignableRole {
  role_code: string;
  name: string;
  description: string;
  scope: string;
  is_wildcard: boolean;
  /** A customer role (auth-api CUSTOMER_ROLES): given by the services' own signup flows. */
  is_customer?: boolean;
  permission_codes: string[];
}

function httpStatus(err: unknown): number | undefined {
  return (err as { response?: { status?: number } })?.response?.status;
}

/**
 * The roles the signed-in person may give in this organisation: the plan's services and
 * cross-service job roles, limited to what they hold themselves. The Team screen asks for staff
 * roles only (kind "staff"): customer roles come from the services' own signup flows. A 403 (no
 * team permission) is final, so it is not retried; the screen shows an empty state instead.
 */
export function useAssignableRoles(tenantId: string | undefined, kind: 'staff' | 'all' = 'staff') {
  return useQuery<AssignableRole[]>({
    queryKey: ['assignable-roles', tenantId, kind],
    queryFn: async () => {
      const response = await apiClient.get(`/api/v1/admin/tenants/${tenantId}/assignable-roles?kind=${kind}`);
      const raw = ((response as { data?: unknown }).data ?? response) as { roles?: AssignableRole[] };
      return raw?.roles ?? [];
    },
    enabled: !!tenantId,
    staleTime: STALE_MS,
    retry: (count, err) => httpStatus(err) !== 403 && httpStatus(err) !== 401 && count < 2,
  });
}

export function useAddTenantMember(tenantId: string | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: AddTenantMemberPayload): Promise<AddTenantMemberResult> => {
      if (!tenantId) throw new Error('Tenant ID is required');
      const response = await apiClient.post(
        `/api/v1/admin/tenants/${tenantId}/members`,
        payload
      );
      return ((response as { data?: unknown }).data ?? response) as AddTenantMemberResult;
    },
    onSuccess: () => {
      if (tenantId) {
        queryClient.invalidateQueries({ queryKey: tenantMemberKeys(tenantId).all() });
      }
    },
  });
}

interface UpdateTenantMemberPayload {
  user_id: string;
  roles?: string[];
  outlet_id?: string;
  /** Limits a manager to these outlets; empty means tenant-wide. */
  outlet_ids?: string[];
  status?: string;
  /** Assign these services (each in the plan and backed by a role, else 422). */
  services?: string[];
  /** Clear the assignment so the services follow the roles again. */
  services_follow_roles?: boolean;
}

export function useUpdateTenantMember(tenantId: string | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: UpdateTenantMemberPayload) => {
      if (!tenantId) throw new Error('Tenant ID is required');
      const { user_id, ...data } = payload;
      const response = await apiClient.put(
        `/api/v1/admin/tenants/${tenantId}/members/${user_id}`,
        data
      );
      return (response as { data?: unknown }).data ?? response;
    },
    onSuccess: () => {
      if (tenantId) {
        queryClient.invalidateQueries({ queryKey: tenantMemberKeys(tenantId).all() });
      }
    },
  });
}

// Tenant-scoped member lifecycle: active | suspended | deactivated | inactive (#3).
export function useSetTenantMemberStatus(tenantId: string | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ userId, status, roles }: { userId: string; status: string; roles: string[] }) => {
      if (!tenantId) throw new Error('Tenant ID is required');
      // Include current roles so the PUT doesn't wipe them.
      const response = await apiClient.put(
        `/api/v1/admin/tenants/${tenantId}/members/${userId}`,
        { roles, status }
      );
      return (response as { data?: unknown }).data ?? response;
    },
    onSuccess: () => {
      if (tenantId) {
        queryClient.invalidateQueries({ queryKey: tenantMemberKeys(tenantId).all() });
      }
    },
  });
}

// Staff, beyond owners and admins, who see this organisation in the in-app organisation switcher
// of the apps they use (cross-business access; owners, admins and platform owners need no grant).
export const orgSwitcherMembersKey = (tenantId: string) => ['org-switcher-members', tenantId] as const;

export function useOrgSwitcherMembers(tenantId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: tenantId ? orgSwitcherMembersKey(tenantId) : ['org-switcher-members'],
    queryFn: async (): Promise<string[]> => {
      const response = await apiClient.get(`/api/v1/admin/tenants/${tenantId}/org-switcher-members`);
      const raw = ((response as { data?: unknown }).data ?? response) as { user_ids?: string[] };
      return raw?.user_ids ?? [];
    },
    enabled: enabled && !!tenantId,
    staleTime: STALE_MS,
  });
}

export function useSetOrgSwitcherMembers(tenantId: string | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (userIds: string[]): Promise<string[]> => {
      if (!tenantId) throw new Error('Tenant ID is required');
      const response = await apiClient.put(`/api/v1/admin/tenants/${tenantId}/org-switcher-members`, { user_ids: userIds });
      const raw = ((response as { data?: unknown }).data ?? response) as { user_ids?: string[] };
      return raw?.user_ids ?? [];
    },
    onSuccess: (ids) => {
      if (tenantId) queryClient.setQueryData(orgSwitcherMembersKey(tenantId), ids);
    },
  });
}

// Sets a 4-digit service PIN for a member (POS/Inventory terminal login).
export function useSetMemberPin(tenantId: string | undefined) {
  return useMutation({
    mutationFn: async ({ userId, pin, service }: { userId: string; pin: string; service: string }) => {
      if (!tenantId) throw new Error('Tenant ID is required');
      const response = await apiClient.post(
        `/api/v1/admin/tenants/${tenantId}/members/${userId}/service-pin`,
        { pin, service }
      );
      return (response as { data?: unknown }).data ?? response;
    },
  });
}

export function useRemoveTenantMember(tenantId: string | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (userId: string) => {
      if (!tenantId) throw new Error('Tenant ID is required');
      const response = await apiClient.delete(
        `/api/v1/admin/tenants/${tenantId}/members/${userId}`
      );
      return (response as { data?: unknown }).data ?? response;
    },
    onSuccess: () => {
      if (tenantId) {
        queryClient.invalidateQueries({ queryKey: tenantMemberKeys(tenantId).all() });
      }
    },
  });
}

// Notification templates and providers are owned by notifications-api/ui; auth-ui redirects to notifications-ui.

// ── OAuth Clients ─────────────────────────────────────────────────────────────

export interface OAuthClient {
  id: string;
  client_id: string;
  client_secret?: string;
  name: string;
  redirect_uris: string[];
  allowed_scopes: string[];
  public: boolean;
  tenant_id?: string;
  created_at: string;
  updated_at: string;
}

export const oauthClientKeys = { all: () => ['admin', 'clients'] as const };

export function useOAuthClients(enabled = true) {
  return useQuery({
    queryKey: oauthClientKeys.all(),
    enabled,
    queryFn: async () => {
      const response = await apiClient.get('/api/v1/admin/clients');
      // API returns pagination wrapper: { data: OAuthClient[], total, limit, page, hasMore }
      const body = (response as any).data;
      const items = body?.data ?? body ?? [];
      return Array.isArray(items) ? (items as OAuthClient[]) : [];
    },
    staleTime: STALE_MS,
  });
}

/** Developer apps the caller can see (platform owners: all; developers: their tenant's). */
export interface DeveloperAppSummary {
  id: string;
  name: string;
  app_type: string;
  environment: string;
  status: string;
  client_id: string;
  created_at: string;
  last_used_at?: string;
}

export function useDeveloperApps() {
  return useQuery({
    queryKey: ['admin', 'apps'] as const,
    queryFn: async () => {
      const response = await apiClient.get<DeveloperAppSummary[]>('/api/v1/admin/apps');
      return Array.isArray(response.data) ? response.data : [];
    },
    staleTime: STALE_MS,
  });
}

/**
 * Open API access requests: every pending request for a platform owner, or the caller's own
 * requests otherwise. Returns the count still awaiting a decision.
 */
export function useOpenAccessRequests(isPlatformOwner: boolean) {
  return useQuery({
    queryKey: ['integration-requests', 'open', isPlatformOwner] as const,
    queryFn: async () => {
      const path = isPlatformOwner ? '/api/v1/admin/integration-requests?status=pending' : '/api/v1/integration-requests/mine';
      const response = await apiClient.get<Array<{ status?: string }>>(path);
      const rows = Array.isArray(response.data) ? response.data : [];
      return rows.filter((r) => !r.status || r.status === 'pending' || r.status === 'in_review').length;
    },
    staleTime: STALE_MS,
  });
}

export function useCreateOAuthClient() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: { client_id: string; name: string; redirect_uris: string[]; scopes: string[]; public: boolean }) => {
      const response = await apiClient.post('/api/v1/admin/clients', payload);
      return (response as { data?: OAuthClient }).data ?? response;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: oauthClientKeys.all() });
    },
  });
}

export function useUpdateOAuthClient() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...payload }: { id: string; name?: string; redirect_uris?: string[]; scopes?: string[]; public?: boolean }) => {
      const response = await apiClient.patch(`/api/v1/admin/clients/${id}`, payload);
      return (response as { data?: OAuthClient }).data ?? response;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: oauthClientKeys.all() });
    },
  });
}

export function useDeleteOAuthClient() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const response = await apiClient.delete(`/api/v1/admin/clients/${id}`);
      return (response as { data?: any }).data ?? response;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: oauthClientKeys.all() });
    },
  });
}

// ── Users (platform admin) ───────────────────────────────────────────────────

export interface UserMembership {
  tenant_id: string;
  roles: string[];
  status: string;
}

export interface PlatformUser {
  id: string;
  email: string;
  status: string;
  primary_tenant_id?: string;
  profile?: Record<string, any>;
  last_login_at?: string;
  terms_accepted: boolean;
  memberships?: UserMembership[];
  /** system: a platform-management account, never a tenant's staff; person otherwise. */
  account_type?: AccountType;
  created_at: string;
  updated_at: string;
}

export interface UsersResponse {
  users: PlatformUser[];
  pagination: { total: number; page: number; limit: number; pages: number };
}

export const userKeys = {
  all: (params?: Record<string, string>) => ['admin', 'users', params ?? {}] as const,
  detail: (id: string) => ['admin', 'users', id] as const,
};

export function useAdminUsers(params: { status?: string; tenant_id?: string; role?: string; search?: string; page?: number; limit?: number } = {}) {
  const q = new URLSearchParams();
  if (params.status) q.set('status', params.status);
  if (params.tenant_id) q.set('tenant_id', params.tenant_id);
  if (params.role) q.set('role', params.role);
  if (params.search) q.set('search', params.search);
  if (params.page) q.set('page', String(params.page));
  if (params.limit) q.set('limit', String(params.limit));
  const qs = q.toString();

  return useQuery({
    queryKey: userKeys.all(Object.fromEntries(q)),
    queryFn: async ({ signal }) => {
      const response = await apiClient.get(`/api/v1/admin/users${qs ? '?' + qs : ''}`, { signal });
      // API returns pagination wrapper: { data: PlatformUser[], total, limit, page, hasMore }
      // Transform into UsersResponse shape that the users page expects.
      const body = (response as any).data;
      const total = body?.total ?? 0;
      const lim = body?.limit ?? 50;
      return {
        users: (body?.data ?? []) as PlatformUser[],
        pagination: {
          total,
          page: body?.page ?? 1,
          limit: lim,
          pages: lim > 0 ? Math.ceil(total / lim) : 1,
        },
      } as UsersResponse;
    },
    staleTime: STALE_MS,
    // Keep the current rows on screen while the next search loads.
    placeholderData: (prev) => prev,
  });
}

export function useAdminUser(id: string) {
  return useQuery({
    queryKey: userKeys.detail(id),
    queryFn: async () => {
      const response = await apiClient.get<PlatformUser>(`/api/v1/admin/users/${id}`);
      return ((response as unknown as { data?: PlatformUser }).data ?? response) as PlatformUser;
    },
    enabled: !!id,
    staleTime: STALE_MS,
  });
}

export function useUpdateAdminUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...payload }: { id: string; email?: string; profile?: Record<string, any> }) => {
      const response = await apiClient.patch(`/api/v1/admin/users/${id}`, payload);
      return ((response as unknown as { data?: PlatformUser }).data ?? response) as PlatformUser;
    },
    onSuccess: (_data, vars) => {
      queryClient.invalidateQueries({ queryKey: userKeys.all() });
      queryClient.invalidateQueries({ queryKey: userKeys.detail(vars.id) });
    },
  });
}

/**
 * Marks an account as a system account or a person (platform owners only, audited by auth-api).
 * The new value reaches the person's tokens at their next sign-in or refresh.
 */
export function useSetAccountType() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, account_type }: { id: string; account_type: AccountType }) => {
      const response = await apiClient.patch(`/api/v1/admin/users/${id}/account-type`, { account_type });
      return ((response as unknown as { data?: PlatformUser }).data ?? response) as PlatformUser;
    },
    onSuccess: (_data, vars) => {
      queryClient.invalidateQueries({ queryKey: userKeys.all() });
      queryClient.invalidateQueries({ queryKey: userKeys.detail(vars.id) });
    },
  });
}

export function useAdminUserAction() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, action }: { id: string; action: 'suspend' | 'deactivate' | 'activate' }) => {
      const response = await apiClient.post(`/api/v1/admin/users/${id}/${action}`, {});
      return (response as { data?: any }).data ?? response;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: userKeys.all() });
    },
  });
}

// usePurgeAdminUser calls auth-api's true hard-delete (POST .../purge), not the plain
// DELETE endpoint (which only sets status="deleted" and retains every row) — the "Delete"
// action on the platform Users page needs to actually remove the account and its identity
// data, not just hide it. auth-api cascades its own tables in one transaction and then
// publishes auth.user.deleted for every other service to clean up its own local copy.
export function usePurgeAdminUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      await apiClient.post(`/api/v1/admin/users/${id}/purge`, {});
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: userKeys.all() });
    },
  });
}

export interface CreateUserResult {
  id: string;
  email: string;
  status: string;
  temp_password?: string;
}

export function useCreateAdminUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: { email: string; name?: string; phone?: string; password?: string; primary_tenant_id?: string }): Promise<CreateUserResult> => {
      const response = await apiClient.post('/api/v1/admin/users', payload);
      return ((response as { data?: CreateUserResult }).data ?? response) as CreateUserResult;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: userKeys.all() });
    },
  });
}

export function useAdminResetPassword() {
  return useMutation({
    mutationFn: async ({ id, new_password }: { id: string; new_password?: string }): Promise<{ temp_password?: string }> => {
      const response = await apiClient.post(`/api/v1/admin/users/${id}/reset-password`, new_password ? { new_password } : {});
      return ((response as { data?: { temp_password?: string } }).data ?? response) as { temp_password?: string };
    },
  });
}

export function useAdminSendResetEmail() {
  return useMutation({
    mutationFn: async (id: string) => {
      const response = await apiClient.post(`/api/v1/admin/users/${id}/send-password-reset`, {});
      return (response as { data?: unknown }).data ?? response;
    },
  });
}

export function useAdminSetMfaEnforcement() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, enforced }: { id: string; enforced: boolean }) => {
      const response = await apiClient.post(`/api/v1/admin/users/${id}/mfa-enforcement`, { enforced });
      return (response as { data?: unknown }).data ?? response;
    },
    onSuccess: (_d, vars) => {
      queryClient.invalidateQueries({ queryKey: userKeys.detail(vars.id) });
    },
  });
}

// Add a user (by user_id) to a tenant with roles — used by platform-admin
// membership editing. Reuses the tenant-members endpoint.
export function useAddUserToTenant() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ tenantId, userId, roles }: { tenantId: string; userId: string; roles: string[] }) => {
      const response = await apiClient.post(`/api/v1/admin/tenants/${tenantId}/members`, { user_id: userId, roles });
      return (response as { data?: unknown }).data ?? response;
    },
    onSuccess: (_d, vars) => {
      queryClient.invalidateQueries({ queryKey: userKeys.detail(vars.userId) });
      queryClient.invalidateQueries({ queryKey: userKeys.all() });
    },
  });
}

export function useSetUserTenantRoles() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ tenantId, userId, roles }: { tenantId: string; userId: string; roles: string[] }) => {
      const response = await apiClient.put(`/api/v1/admin/tenants/${tenantId}/members/${userId}`, { roles });
      return (response as { data?: unknown }).data ?? response;
    },
    onSuccess: (_d, vars) => {
      queryClient.invalidateQueries({ queryKey: userKeys.detail(vars.userId) });
    },
  });
}

export function useRemoveUserFromTenant() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ tenantId, userId }: { tenantId: string; userId: string }) => {
      const response = await apiClient.delete(`/api/v1/admin/tenants/${tenantId}/members/${userId}`);
      return (response as { data?: unknown }).data ?? response;
    },
    onSuccess: (_d, vars) => {
      queryClient.invalidateQueries({ queryKey: userKeys.detail(vars.userId) });
      queryClient.invalidateQueries({ queryKey: userKeys.all() });
    },
  });
}

// Platform-admin variant of useSetMemberPin: the target tenant is chosen per
// call (a platform user may belong to several orgs), reusing the same
// tenant-scoped service-pin endpoint. Platform owners bypass the tenant-admin
// check server-side, so this works across any tenant the user is a member of.
export function useAdminSetUserServicePin() {
  return useMutation({
    mutationFn: async ({ tenantId, userId, pin, service }: { tenantId: string; userId: string; pin: string; service: string }) => {
      const response = await apiClient.post(
        `/api/v1/admin/tenants/${tenantId}/members/${userId}/service-pin`,
        { pin, service }
      );
      return (response as { data?: unknown }).data ?? response;
    },
  });
}

// ── RBAC: permissions catalogue ───────────────────────────────────────────────

export interface PermissionItem {
  id: number;
  code: string;
  resource: string;
  action: string;
  service: string;
  module: string;
}
export interface PermissionModule {
  module: string;
  permissions: PermissionItem[];
}
export interface PermissionGroup {
  service: string;
  modules: PermissionModule[];
}

export const permissionKeys = { all: () => ['admin', 'permissions'] as const };

export function usePermissionsCatalogue() {
  return useQuery({
    queryKey: permissionKeys.all(),
    queryFn: async () => {
      const response = await apiClient.get('/api/v1/admin/permissions');
      const body = (response as any).data;
      return (body?.groups ?? []) as PermissionGroup[];
    },
    staleTime: STALE_MS,
  });
}

// ── RBAC: roles ────────────────────────────────────────────────────────────────

export interface Role {
  role_code: string;
  name: string;
  description?: string;
  is_system: boolean;
  is_wildcard: boolean;
  scope?: string;
  permission_count: number;
  member_count: number;
  created_at: string;
  updated_at: string;
}

export interface RoleDetail {
  role: Role;
  permission_codes: string[];
}

export const roleKeys = {
  all: () => ['admin', 'roles'] as const,
  detail: (code: string) => ['admin', 'roles', code] as const,
};

export function useRoles() {
  return useQuery({
    queryKey: roleKeys.all(),
    queryFn: async () => {
      const response = await apiClient.get('/api/v1/admin/roles');
      const body = (response as any).data;
      return (body?.roles ?? []) as Role[];
    },
    staleTime: STALE_MS,
  });
}

export function useRole(code: string | undefined) {
  return useQuery({
    queryKey: roleKeys.detail(code ?? ''),
    queryFn: async () => {
      const response = await apiClient.get(`/api/v1/admin/roles/${code}`);
      return (response as any).data as RoleDetail;
    },
    enabled: !!code,
    staleTime: STALE_MS,
  });
}

export function useCreateRole() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: { role_code: string; name: string; description?: string; scope?: string }) => {
      const response = await apiClient.post('/api/v1/admin/roles', payload);
      return (response as any).data;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: roleKeys.all() }),
  });
}

export function useUpdateRole() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ code, ...payload }: { code: string; name?: string; description?: string; scope?: string }) => {
      const response = await apiClient.put(`/api/v1/admin/roles/${code}`, payload);
      return (response as any).data;
    },
    onSuccess: (_d, vars) => {
      queryClient.invalidateQueries({ queryKey: roleKeys.all() });
      queryClient.invalidateQueries({ queryKey: roleKeys.detail(vars.code) });
    },
  });
}

export function useDeleteRole() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (code: string) => {
      const response = await apiClient.delete(`/api/v1/admin/roles/${code}`);
      return (response as any).data;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: roleKeys.all() }),
  });
}

export function useSetRolePermissions() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ code, permissionCodes }: { code: string; permissionCodes: string[] }) => {
      const response = await apiClient.put(`/api/v1/admin/roles/${code}/permissions`, {
        permission_codes: permissionCodes,
      });
      return (response as any).data;
    },
    onSuccess: (_d, vars) => {
      queryClient.invalidateQueries({ queryKey: roleKeys.all() });
      queryClient.invalidateQueries({ queryKey: roleKeys.detail(vars.code) });
    },
  });
}

// ── Security: audit logs ────────────────────────────────────────────────────────

export interface AuditLogItem {
  id: string;
  tenant_id?: string;
  user_id?: string;
  action: string;
  resource_type?: string;
  resource_id?: string;
  ip_address?: string;
  user_agent?: string;
  context?: Record<string, any>;
  occurred_at: string;
}

export interface AuditLogFilters {
  page?: number;
  limit?: number;
  entity_type?: string;
  action?: string;
  actor?: string;
  from?: string;
  to?: string;
}

export const auditKeys = {
  all: () => ['admin', 'audit-logs'] as const,
  list: (f: AuditLogFilters) => ['admin', 'audit-logs', f] as const,
};

export function useAuditLogs(filters: AuditLogFilters = {}) {
  return useQuery({
    queryKey: auditKeys.list(filters),
    queryFn: async () => {
      const params = new URLSearchParams();
      if (filters.page) params.set('page', String(filters.page));
      if (filters.limit) params.set('limit', String(filters.limit));
      if (filters.entity_type) params.set('entity_type', filters.entity_type);
      if (filters.action) params.set('action', filters.action);
      if (filters.actor) params.set('actor', filters.actor);
      if (filters.from) params.set('from', filters.from);
      if (filters.to) params.set('to', filters.to);
      const qs = params.toString();
      const response = await apiClient.get(`/api/v1/admin/audit-logs${qs ? `?${qs}` : ''}`);
      const body = (response as any).data;
      return {
        data: (body?.data ?? []) as AuditLogItem[],
        total: (body?.total ?? 0) as number,
        page: (body?.page ?? 1) as number,
        limit: (body?.limit ?? 50) as number,
        hasMore: (body?.hasMore ?? false) as boolean,
      };
    },
    staleTime: 30 * 1000,
  });
}

// ── Security: password policy ─────────────────────────────────────────────────

export interface PasswordPolicy {
  min_length: number;
  require_upper: boolean;
  require_lower: boolean;
  require_digit: boolean;
  require_symbol: boolean;
  expiry_days: number;
  reuse_block_count: number;
}

export const passwordPolicyKeys = { all: () => ['admin', 'password-policy'] as const };

export function usePasswordPolicy() {
  return useQuery({
    queryKey: passwordPolicyKeys.all(),
    queryFn: async () => {
      const response = await apiClient.get('/api/v1/admin/password-policy');
      const body = (response as any).data;
      return (body?.policy ?? null) as PasswordPolicy | null;
    },
    staleTime: STALE_MS,
  });
}

export function useUpdatePasswordPolicy() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: PasswordPolicy) => {
      const response = await apiClient.put('/api/v1/admin/password-policy', payload);
      const body = (response as any).data;
      return (body?.policy ?? payload) as PasswordPolicy;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: passwordPolicyKeys.all() }),
  });
}

// ── Security: MFA policy (platform owners only) ───────────────────────────────
// Which members must sign in with an authenticator app: a platform default, and each tenant's
// own rule (or none, to follow the default). auth-api: GET/PATCH /admin/mfa-policy and
// /admin/tenants/{id}/mfa-policy.

export interface MfaPolicy {
  required_roles: string[];
  all_accounts: boolean;
}

export interface MfaPolicyView {
  policy: MfaPolicy;
  inherited: boolean;
  effective: MfaPolicy;
  available_roles: string[];
}

export interface MfaPolicyUpdate extends MfaPolicy {
  inherit?: boolean;
}

export const mfaPolicyKeys = {
  platform: () => ['admin', 'mfa-policy', 'platform'] as const,
  tenant: (tenantId: string) => ['admin', 'mfa-policy', 'tenant', tenantId] as const,
};

function mfaPolicyPath(tenantId?: string) {
  return tenantId ? `/api/v1/admin/tenants/${encodeURIComponent(tenantId)}/mfa-policy` : '/api/v1/admin/mfa-policy';
}

function normalizeMfaPolicyView(body: any): MfaPolicyView {
  const policy = (p: any): MfaPolicy => ({
    required_roles: Array.isArray(p?.required_roles) ? p.required_roles : [],
    all_accounts: !!p?.all_accounts,
  });
  return {
    policy: policy(body?.policy),
    inherited: !!body?.inherited,
    effective: policy(body?.effective),
    available_roles: Array.isArray(body?.available_roles) ? body.available_roles : [],
  };
}

/** The platform default (tenantId omitted) or one tenant's rule. */
export function useMfaPolicy(tenantId?: string) {
  return useQuery({
    queryKey: tenantId ? mfaPolicyKeys.tenant(tenantId) : mfaPolicyKeys.platform(),
    queryFn: async () => {
      const response = await apiClient.get(mfaPolicyPath(tenantId));
      return normalizeMfaPolicyView((response as any).data);
    },
    staleTime: STALE_MS,
  });
}

export function useUpdateMfaPolicy(tenantId?: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: MfaPolicyUpdate) => {
      const body = tenantId ? payload : { required_roles: payload.required_roles, all_accounts: payload.all_accounts };
      const response = await apiClient.patch(mfaPolicyPath(tenantId), body);
      return normalizeMfaPolicyView((response as any).data);
    },
    onSuccess: (view) => {
      queryClient.setQueryData(tenantId ? mfaPolicyKeys.tenant(tenantId) : mfaPolicyKeys.platform(), view);
      // A platform default change moves every tenant that follows it.
      if (!tenantId) queryClient.invalidateQueries({ queryKey: ['admin', 'mfa-policy', 'tenant'] });
    },
  });
}
