// An outlet's own brand, kept in its metadata.brand (auth-api internal/services/outletbrand). What an
// outlet leaves blank comes from its business when the brand is read, so a branch normally sets
// nothing. A business inside another (The Nook under Urban Loft) sets its own name, logo and sender.

export type SenderPolicy = 'inherit' | 'own';

export type OutletBrandForm = {
  name: string;
  logo_url: string;
  website: string;
  contact_email: string;
  contact_phone: string;
  primary: string;
  secondary: string;
  accent: string;
  sender: SenderPolicy;
};

export const emptyBrandForm: OutletBrandForm = {
  name: '', logo_url: '', website: '', contact_email: '', contact_phone: '', primary: '', secondary: '', accent: '', sender: 'inherit',
};

const COLOR_KEYS = ['primary', 'secondary', 'accent'] as const;
const STRING_KEYS = ['name', 'logo_url', 'website', 'contact_email', 'contact_phone'] as const;
const HEX = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

const str = (v: unknown) => (typeof v === 'string' ? v : '');

/** The form for an outlet's stored brand. */
export function brandFormFrom(metadata?: Record<string, unknown>): OutletBrandForm {
  const b = (metadata?.brand ?? {}) as Record<string, unknown>;
  const colors = (b.colors ?? {}) as Record<string, unknown>;
  return {
    name: str(b.name), logo_url: str(b.logo_url), website: str(b.website),
    contact_email: str(b.contact_email), contact_phone: str(b.contact_phone),
    primary: str(colors.primary), secondary: str(colors.secondary), accent: str(colors.accent),
    sender: b.sender === 'own' ? 'own' : 'inherit',
  };
}

/** The metadata.brand to save: only what the outlet sets, or null to clear a brand left empty. */
export function brandFromForm(f: OutletBrandForm): Record<string, unknown> | null {
  const out: Record<string, unknown> = {};
  for (const k of STRING_KEYS) if (f[k].trim()) out[k] = f[k].trim();
  const colors: Record<string, string> = {};
  for (const k of COLOR_KEYS) if (f[k].trim()) colors[k] = f[k].trim();
  if (Object.keys(colors).length > 0) out.colors = colors;
  if (f.sender === 'own') out.sender = 'own';
  return Object.keys(out).length > 0 ? out : null;
}

const PHONE = /^\+?[0-9 ()-]{7,32}$/;

function webURL(s: string): boolean {
  try {
    const u = new URL(s);
    return (u.protocol === 'https:' || u.protocol === 'http:') && u.host !== '';
  } catch {
    return false;
  }
}

/** What the server would refuse (same rules as outletbrand.Validate), in words, or null when it can be saved. */
export function brandProblem(f: OutletBrandForm): string | null {
  for (const k of COLOR_KEYS) if (f[k].trim() && !HEX.test(f[k].trim())) return `The ${k} colour must look like #0f766e.`;
  if (f.website.trim() && !webURL(f.website.trim())) return 'The website must be an http or https address.';
  if (f.contact_email.trim() && !/^[^\s@]+@[^\s@]+$/.test(f.contact_email.trim())) return 'The brand email is not a valid address.';
  if (f.contact_phone.trim() && !PHONE.test(f.contact_phone.trim())) return 'The brand phone is not a phone number.';
  if ([...f.name.trim()].length > 120) return 'The brand name is longer than 120 characters.';
  return null;
}

/** True when the outlet sets anything of its own. */
export const hasOwnBrand = (metadata?: Record<string, unknown>) => brandFromForm(brandFormFrom(metadata)) !== null;
