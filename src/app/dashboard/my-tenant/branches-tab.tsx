'use client';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PhoneInputField } from '@bengo-hub/shared-ui-lib/contact';
import { useToast } from '@/hooks/use-toast';
import apiClient from '@/lib/api-client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, Loader2, LocateFixed, MapPin, Pencil, Plus, Store, X } from 'lucide-react';
import { useState } from 'react';
import { ImageUploadField } from '@/components/ui/image-upload-field';
import { brandFormFrom, brandFromForm, brandProblem, emptyBrandForm, hasOwnBrand, type OutletBrandForm } from '@/lib/outlet-brand';
import { outletsPath, type TenantOutlet } from './shared';

/** Reads the branch's own contact phone/email out of its free-form metadata (the
 *  `contact_phones: [{label, value}]` convention pos-api's receipt printer already reads). */
function branchContact(o: Pick<TenantOutlet, 'metadata'>) {
  const meta = o.metadata ?? {};
  const phones = Array.isArray(meta.contact_phones) ? meta.contact_phones as { label?: string; value?: string }[] : [];
  const phone = phones.find((p) => p?.value)?.value ?? '';
  const email = typeof meta.contact_email === 'string' ? meta.contact_email : '';
  return { phone, email };
}

// Authoritative outlet use_case list — MUST match auth-api usecase.KnownUseCases.
// The chosen use case controls which downstream services (POS, inventory, logistics,
// ISP, TruLoad …) the branch syncs to, so surface human labels but send the raw value.
const OUTLET_USE_CASES: { value: string; label: string }[] = [
  { value: 'hospitality', label: 'Hospitality — restaurant / café / bar' },
  { value: 'retail', label: 'Retail — shop / supermarket' },
  { value: 'quick_service', label: 'Quick Service — fast food / takeaway' },
  { value: 'pharmacy', label: 'Pharmacy' },
  { value: 'hospital', label: 'Hospital / Clinic' },
  { value: 'services', label: 'Services' },
  { value: 'warehouse', label: 'Warehouse / stock only' },
  { value: 'manufacturing', label: 'Manufacturing' },
  { value: 'logistics', label: 'Logistics / delivery' },
  { value: 'commercial_weighing', label: 'Commercial Weighing' },
  { value: 'axle_load_enforcement', label: 'Axle Load Enforcement' },
  { value: 'isp', label: 'ISP / Hotspot' },
];

// ── Branches / Outlets ───────────────────────────────────────────────────────

const emptyBranchForm = {
  code: '', name: '', use_case: 'retail', address: '', is_hq: false, status: 'active',
  contact_phone: '', contact_email: '', etims_branch_id: '',
  latitude: '', longitude: '',
};
type BranchForm = typeof emptyBranchForm;

export function BranchesTab({ tenantSlug }: { tenantSlug: string }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const { data: outlets = [], isLoading } = useQuery<TenantOutlet[]>({
    queryKey: ['tenant-outlets', tenantSlug],
    queryFn: async () => {
      const res = await apiClient.get(outletsPath(tenantSlug));
      const raw = (res as { data?: unknown }).data ?? res;
      return Array.isArray(raw) ? raw as TenantOutlet[] : [];
    },
    enabled: !!tenantSlug,
    staleTime: 5 * 60 * 1000,
  });

  // null = closed, {} (no id) = creating, {id…} = editing an existing outlet.
  const [editing, setEditing] = useState<TenantOutlet | null>(null);
  const [form, setForm] = useState<BranchForm>(emptyBranchForm);
  const [brand, setBrand] = useState<OutletBrandForm>(emptyBrandForm);
  const [saving, setSaving] = useState(false);
  const [formOpen, setFormOpen] = useState(false);

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['tenant-outlets', tenantSlug] });

  const openCreate = () => {
    setEditing(null);
    setForm(emptyBranchForm);
    setBrand(emptyBrandForm);
    setFormOpen(true);
  };

  const openEdit = (o: TenantOutlet) => {
    setEditing(o);
    const { phone, email } = branchContact(o);
    setForm({
      code: o.code ?? '',
      name: o.name ?? '',
      use_case: o.use_case ?? 'retail',
      address: o.address ?? '',
      is_hq: !!o.is_hq,
      status: o.status ?? 'active',
      contact_phone: phone,
      contact_email: email,
      etims_branch_id: typeof o.metadata?.etims_branch_id === 'string' ? o.metadata.etims_branch_id : '',
      latitude: typeof o.metadata?.latitude === 'number' ? String(o.metadata.latitude) : '',
      longitude: typeof o.metadata?.longitude === 'number' ? String(o.metadata.longitude) : '',
    });
    setBrand(brandFormFrom(o.metadata));
    setFormOpen(true);
  };

  const fillMyLocation = () => {
    if (!navigator.geolocation) {
      toast({ title: 'This browser cannot share its location', variant: 'destructive' });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => setForm((f) => ({ ...f, latitude: pos.coords.latitude.toFixed(6), longitude: pos.coords.longitude.toFixed(6) })),
      () => toast({ title: 'Location permission was denied', variant: 'destructive' }),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const closeForm = () => {
    setFormOpen(false);
    setEditing(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.code.trim() || !form.name.trim()) {
      toast({ title: 'Code and name are required', variant: 'destructive' });
      return;
    }
    // The map pin anchors delivery pricing and rider dispatch for this branch.
    const pin = parsePin(form.latitude, form.longitude);
    if (pin === 'invalid') {
      toast({ title: 'Enter both latitude and longitude, or leave both empty', variant: 'destructive' });
      return;
    }
    const brandIssue = brandProblem(brand);
    if (brandIssue) {
      toast({ title: brandIssue, variant: 'destructive' });
      return;
    }
    const ownBrand = brandFromForm(brand);
    setSaving(true);
    try {
      // Merge into whatever metadata this branch already has (never authored via this form,
      // e.g. set by a script) so saving contact details doesn't clobber unrelated keys.
      const metadata = {
        ...(editing?.metadata ?? {}),
        contact_phones: form.contact_phone.trim() ? [{ label: 'Branch', value: form.contact_phone.trim() }] : [],
        contact_email: form.contact_email.trim() || undefined,
        etims_branch_id: form.etims_branch_id.trim() || undefined,
        // The outlet's own brand; null clears one left empty (auth-api keeps a brand the request omits).
        brand: ownBrand ?? (editing ? null : undefined),
      };
      if (editing) {
        // Backend UpdateOutlet ignores code (immutable) — send the editable fields only.
        await apiClient.put(`${outletsPath(tenantSlug)}/${editing.id}`, {
          name: form.name.trim(),
          use_case: form.use_case,
          address: form.address.trim(),
          status: form.status,
          is_hq: form.is_hq,
          metadata,
          ...(pin ?? {}),
        });
        toast({ title: `Branch "${form.name}" updated` });
      } else {
        await apiClient.post(outletsPath(tenantSlug), {
          code: form.code.trim().toUpperCase(),
          name: form.name.trim(),
          use_case: form.use_case,
          address: form.address.trim(),
          is_hq: form.is_hq,
          metadata,
          ...(pin ?? {}),
        });
        toast({ title: `Branch "${form.name}" created` });
      }
      await invalidate();
      closeForm();
    } catch (err) {
      const response = (err as { response?: { status?: number; data?: { message?: string } | string } }).response;
      const status = response?.status;
      const body = response?.data;
      let msg = 'Failed to save branch';
      if (status === 409) msg = 'A branch with that code already exists';
      // A refused brand comes back as plain text naming the field.
      else if (status === 400 && typeof body === 'string' && body.trim()) msg = body.trim();
      else if (status === 403) msg = 'You do not have permission to manage branches';
      else if (status === 422) msg = 'Invalid use case for this branch';
      // Structural plan limit (max_outlets) — server message already names the limit; falls back
      // to a generic upgrade prompt if the body shape ever changes.
      else if (status === 402) msg = (typeof body === 'object' ? body?.message : undefined) ?? "You've reached your plan's outlet limit. Upgrade your plan to add more outlets.";
      toast({ title: msg, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const handleArchive = async (o: TenantOutlet) => {
    if (o.is_hq) {
      toast({ title: 'The HQ branch cannot be archived', variant: 'destructive' });
      return;
    }
    if (!confirm(`Archive branch "${o.name}"? Staff assigned here will need reassigning.`)) return;
    try {
      await apiClient.delete(`${outletsPath(tenantSlug)}/${o.id}`);
      toast({ title: `Branch "${o.name}" archived` });
      await invalidate();
    } catch {
      toast({ title: 'Failed to archive branch', variant: 'destructive' });
    }
  };

  const activeOutlets = outlets.filter((o) => o.status !== 'archived');
  const archivedOutlets = outlets.filter((o) => o.status === 'archived');
  const useCaseLabel = (v?: string) => OUTLET_USE_CASES.find((u) => u.value === v)?.label ?? v ?? '—';

  return (
    <div className="space-y-8">
      {/* Header + add button */}
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Store className="h-5 w-5 text-primary" /> Branches &amp; Outlets
          </h2>
          <p className="text-xs text-slate-400 mt-1 max-w-xl">
            Each branch is a physical location (shop, café, warehouse…). Staff, POS tills, stock and
            reporting are scoped per branch. The chosen use case controls which apps the branch syncs to.
          </p>
        </div>
        <Button onClick={openCreate}
          className="h-11 px-5 rounded-2xl bg-primary hover:bg-primary/90 text-white font-bold shadow-lg shadow-primary/20 gap-2">
          <Plus className="h-4 w-4" /> Add Branch
        </Button>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-16 text-slate-400">
          <Loader2 className="h-6 w-6 animate-spin" />
        </div>
      ) : activeOutlets.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 gap-3 text-center rounded-3xl border border-dashed border-slate-200 dark:border-slate-700">
          <Store className="h-10 w-10 text-slate-300" />
          <p className="text-slate-500 font-medium">No branches yet.</p>
          <p className="text-sm text-slate-400">Add your first branch to start assigning staff and tills.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {activeOutlets.map((o) => (
            <div key={o.id}
              className="p-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 shadow-sm">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-bold text-slate-900 dark:text-white truncate">{o.name}</h3>
                    {o.is_hq && (
                      <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-primary/10 text-primary">HQ</span>
                    )}
                    {hasOwnBrand(o.metadata) && (
                      <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-sky-100 text-sky-700 dark:bg-sky-500/20 dark:text-sky-400">Own brand</span>
                    )}
                    {o.status && o.status !== 'active' && (
                      <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-100 text-amber-700">{o.status}</span>
                    )}
                  </div>
                  <p className="text-xs font-mono text-slate-400 mt-0.5">{o.code}</p>
                  <p className="text-xs text-slate-500 mt-2">{useCaseLabel(o.use_case)}</p>
                  {typeof o.metadata?.etims_branch_id === 'string' && o.metadata.etims_branch_id && (
                    <p className="text-xs text-slate-400 mt-1 font-mono">KRA branch {o.metadata.etims_branch_id}</p>
                  )}
                  {o.address && <p className="text-xs text-slate-400 mt-1 flex items-center gap-1"><MapPin className="h-3 w-3" /> {o.address}</p>}
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button onClick={() => openEdit(o)} title="Edit branch"
                    className="p-2 rounded-xl text-slate-400 hover:text-primary hover:bg-primary/5 transition-colors">
                    <Pencil className="h-4 w-4" />
                  </button>
                  {!o.is_hq && (
                    <button onClick={() => handleArchive(o)} title="Archive branch"
                      className="p-2 rounded-xl text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors">
                      <Archive className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {archivedOutlets.length > 0 && (
        <details className="rounded-2xl bg-slate-50 dark:bg-slate-800/50 p-4">
          <summary className="text-xs font-bold uppercase tracking-widest text-slate-400 cursor-pointer">
            Archived branches ({archivedOutlets.length})
          </summary>
          <ul className="mt-3 space-y-1">
            {archivedOutlets.map((o) => (
              <li key={o.id} className="text-sm text-slate-400 flex items-center gap-2">
                <Archive className="h-3 w-3" /> {o.name} <span className="font-mono text-xs">({o.code})</span>
              </li>
            ))}
          </ul>
        </details>
      )}

      {/* Create / Edit modal */}
      {formOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={closeForm}>
          <div className="w-full max-w-lg rounded-3xl bg-white dark:bg-slate-900 p-8 shadow-2xl max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-6">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                {editing ? 'Edit Branch' : 'Add Branch'}
              </h3>
              <button onClick={closeForm} className="text-slate-400 hover:text-slate-600"><X className="h-5 w-5" /></button>
            </div>
            <form onSubmit={handleSubmit} className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <Label className="text-xs font-bold uppercase tracking-widest text-slate-400">Branch Name</Label>
                  <Input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="Westlands Branch"
                    className="h-12 rounded-2xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-bold uppercase tracking-widest text-slate-400">Code</Label>
                  <Input required value={form.code} disabled={!!editing}
                    onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
                    placeholder="WESTLANDS"
                    className="h-12 rounded-2xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono uppercase disabled:opacity-60" />
                  {editing && <p className="text-[11px] text-slate-400">Code can’t be changed after creation.</p>}
                </div>
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-bold uppercase tracking-widest text-slate-400">Type / Use Case</Label>
                <select value={form.use_case} onChange={(e) => setForm({ ...form, use_case: e.target.value })}
                  className="w-full h-12 px-4 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-medium">
                  {OUTLET_USE_CASES.map((u) => <option key={u.value} value={u.value}>{u.label}</option>)}
                </select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-bold uppercase tracking-widest text-slate-400">Address (optional)</Label>
                <Input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })}
                  placeholder="Waiyaki Way, Nairobi"
                  className="h-12 rounded-2xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800" />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-bold uppercase tracking-widest text-slate-400">Map location (for deliveries)</Label>
                <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2">
                  <Input inputMode="decimal" value={form.latitude} onChange={(e) => setForm({ ...form, latitude: e.target.value })}
                    placeholder="Latitude, e.g. 0.4546"
                    className="h-12 rounded-2xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800" />
                  <Input inputMode="decimal" value={form.longitude} onChange={(e) => setForm({ ...form, longitude: e.target.value })}
                    placeholder="Longitude, e.g. 34.1273"
                    className="h-12 rounded-2xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800" />
                  <Button type="button" variant="outline" className="h-12 rounded-2xl" onClick={fillMyLocation}>
                    <LocateFixed className="h-4 w-4 mr-1" /> Use my location
                  </Button>
                </div>
                <p className="text-xs text-slate-400">
                  Delivery fees and rider dispatch start from this pin.
                  {parsePin(form.latitude, form.longitude) && parsePin(form.latitude, form.longitude) !== 'invalid' && (
                    <> <a className="underline" target="_blank" rel="noreferrer"
                      href={`https://www.openstreetmap.org/?mlat=${form.latitude}&mlon=${form.longitude}#map=16/${form.latitude}/${form.longitude}`}>Check it on the map</a></>
                  )}
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <Label className="text-xs font-bold uppercase tracking-widest text-slate-400">Contact Phone (optional)</Label>
                  <PhoneInputField value={form.contact_phone} onChange={(v) => setForm({ ...form, contact_phone: v })} />
                  <p className="text-[11px] text-slate-400">Shown on this branch&apos;s receipts. Falls back to the tenant&apos;s general contact if left blank.</p>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-bold uppercase tracking-widest text-slate-400">Contact Email (optional)</Label>
                  <Input type="email" value={form.contact_email} onChange={(e) => setForm({ ...form, contact_email: e.target.value })}
                    placeholder="branch@example.com"
                    className="h-12 rounded-2xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800" />
                </div>
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-bold uppercase tracking-widest text-slate-400">KRA eTIMS Branch ID (optional)</Label>
                <Input value={form.etims_branch_id} onChange={(e) => setForm({ ...form, etims_branch_id: e.target.value })}
                  placeholder="00"
                  className="h-12 rounded-2xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono" />
                <p className="text-[11px] text-slate-400">
                  The KRA bhfId this branch fiscalises under (e.g. &quot;00&quot;, &quot;01&quot;). Once a real
                  eTIMS device is registered for this branch in Treasury, its actual branch stays
                  authoritative and keeps this label in sync automatically.
                </p>
              </div>
              <BrandFields brand={brand} onChange={setBrand} onError={(message) => toast({ title: message, variant: 'destructive' })} />
              {editing && (
                <div className="space-y-1">
                  <Label className="text-xs font-bold uppercase tracking-widest text-slate-400">Status</Label>
                  <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}
                    className="w-full h-12 px-4 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-medium">
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                  </select>
                </div>
              )}
              <label className="flex items-center gap-3 cursor-pointer select-none">
                <input type="checkbox" checked={form.is_hq} onChange={(e) => setForm({ ...form, is_hq: e.target.checked })}
                  className="h-5 w-5 rounded-md accent-primary" />
                <span className="text-sm text-slate-700 dark:text-slate-300">
                  Set as HQ / main branch <span className="text-slate-400">(only one branch can be HQ)</span>
                </span>
              </label>
              <div className="flex justify-end gap-3 pt-2">
                <Button type="button" variant="outline" onClick={closeForm} className="h-11 px-5 rounded-2xl">Cancel</Button>
                <Button type="submit" disabled={saving}
                  className="h-11 px-6 rounded-2xl bg-primary hover:bg-primary/90 text-white font-bold shadow-lg shadow-primary/20">
                  {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : editing ? 'Save Changes' : 'Create Branch'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

const fieldCls = 'h-12 rounded-2xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800';
const labelCls = 'text-xs font-bold uppercase tracking-widest text-slate-400';

/** The outlet's own brand. Blank fields use the business's, so an ordinary branch leaves this closed. */
function BrandFields({ brand, onChange, onError }: { brand: OutletBrandForm; onChange: (b: OutletBrandForm) => void; onError: (message: string) => void }) {
  const set = (patch: Partial<OutletBrandForm>) => onChange({ ...brand, ...patch });
  const setColor = (k: 'primary' | 'secondary' | 'accent', v: string) => {
    const next = { ...brand };
    next[k] = v;
    onChange(next);
  };
  const own = brandFromForm(brand) !== null;
  return (
    <details open={own} className="rounded-2xl border border-slate-100 dark:border-slate-800 p-4">
      <summary className="text-sm font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
        Own brand {own ? '(set)' : '(uses the business brand)'}
      </summary>
      <div className="space-y-4 mt-4">
        <p className="text-[11px] text-slate-400">
          For a business run as this outlet, such as one merged in. Customers see this name, logo and colours on its
          messages and receipts. Anything left blank uses the business brand.
        </p>
        <div className="space-y-1">
          <Label className={labelCls}>Brand name</Label>
          <Input value={brand.name} maxLength={120} onChange={(e) => set({ name: e.target.value })} placeholder="The Nook" className={fieldCls} />
        </div>
        <ImageUploadField label="Logo" value={brand.logo_url} onChange={(url) => set({ logo_url: url })} onError={onError} />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1">
            <Label className={labelCls}>Website</Label>
            <Input type="url" value={brand.website} onChange={(e) => set({ website: e.target.value })} placeholder="https://example.com" className={fieldCls} />
          </div>
          <div className="space-y-1">
            <Label className={labelCls}>Brand email</Label>
            <Input type="email" value={brand.contact_email} onChange={(e) => set({ contact_email: e.target.value })} placeholder="hello@example.com" className={fieldCls} />
          </div>
        </div>
        <div className="space-y-1">
          <Label className={labelCls}>Brand phone</Label>
          <PhoneInputField value={brand.contact_phone} onChange={(v) => set({ contact_phone: v })} />
        </div>
        <div className="grid grid-cols-3 gap-3">
          {(['primary', 'secondary', 'accent'] as const).map((k) => (
            <div key={k} className="space-y-1">
              <Label className={labelCls}>{k}</Label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  aria-label={`${k} colour`}
                  value={/^#[0-9a-fA-F]{6}$/.test(brand[k]) ? brand[k] : '#000000'}
                  onChange={(e) => setColor(k, e.target.value)}
                  className="h-10 w-10 rounded-lg border border-slate-200 dark:border-slate-700 shrink-0"
                />
                <Input value={brand[k]} onChange={(e) => setColor(k, e.target.value)} placeholder="#0f766e" className="h-10 rounded-xl font-mono text-xs" />
              </div>
            </div>
          ))}
        </div>
        <div className="space-y-1">
          <Label className={labelCls}>Sends messages as</Label>
          <select
            value={brand.sender}
            onChange={(e) => set({ sender: e.target.value === 'own' ? 'own' : 'inherit' })}
            className="w-full h-12 px-4 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-medium"
          >
            <option value="inherit">The business (its email address and WhatsApp number)</option>
            <option value="own">Itself only (its own sender, never the business&apos;s)</option>
          </select>
          {brand.sender === 'own' && (
            <p className="text-[11px] text-slate-400">Until this outlet has its own email or WhatsApp sender set up, those messages are not sent.</p>
          )}
        </div>
      </div>
    </details>
  );
}

/** Reads the form's pin: null when both fields are empty, 'invalid' when half filled or out of range. */
function parsePin(lat: string, lng: string): { latitude: number; longitude: number } | null | 'invalid' {
  if (!lat.trim() && !lng.trim()) return null;
  const la = Number(lat), lo = Number(lng);
  if (!lat.trim() || !lng.trim() || !Number.isFinite(la) || !Number.isFinite(lo)) return 'invalid';
  if (la < -90 || la > 90 || lo < -180 || lo > 180 || (la === 0 && lo === 0)) return 'invalid';
  return { latitude: la, longitude: lo };
}
