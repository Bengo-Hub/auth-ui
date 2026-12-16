import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** SSO base URL for return_to validation (same as api-client). Must be set so service-originated login return_to (sso authorize URL) is allowed. */
const SSO_ISSUER_BASE = (process.env.NEXT_PUBLIC_API_URL || 'https://sso.codevertexafrica.com').replace(/\/$/, '');

/**
 * Apps on their own domain that a sign-in may return to, matched exactly. The same hosts as
 * auth-api's AUTH_SECURITY_TENANT_APP_HOSTS (devops-k8s apps/auth-api/values.yaml): add a new app
 * domain to both, or its people are left on the accounts dashboard after signing in.
 */
const OWN_DOMAIN_APP_HOSTS = [
  'hadiafrica.com',
  'www.hadiafrica.com',
  'staging.hadiafrica.com',
  'theurbanloftcafe.com',
  'urbaneats.theurbanloftcafe.com',
  'alphachinamarket.co.ke',
  'www.alphachinamarket.co.ke',
];

const LOCAL_APP_ORIGINS = [
  'http://localhost:3000',
  'http://localhost:3010',
  'http://localhost:3011',
  'http://localhost:3012',
  'http://localhost:3013',
];

/**
 * Validates that a return URL is safe to redirect to (prevents open redirect attacks).
 * Allows relative paths and absolute URLs that start with SSO issuer or an allowed app origin.
 * Rejects protocol-relative URLs and javascript: URIs.
 */
export function isValidReturnUrl(url: string | null | undefined): boolean {
  if (!url) return false;

  // Allow relative paths
  if (url.startsWith('/')) {
    // Reject protocol-relative URLs (//evil.com)
    if (url.startsWith('//')) return false;

    // Reject backslash tricks (/\evil.com gets normalized to //evil.com in some browsers)
    if (url.startsWith('/\\')) return false;

    // Reject any URL with a colon before the first slash (e.g., javascript:, data:, etc.)
    const colonIndex = url.indexOf(':');
    const slashIndex = url.indexOf('/', 1);
    if (colonIndex !== -1 && (slashIndex === -1 || colonIndex < slashIndex)) return false;

    // auth-ui has no tenant-slug-prefixed routing (unlike pos/ordering/etc.), so
    // /dashboard is the only same-origin destination worth returning to after
    // login. Trusting any relative path here let a stale link, typo, or another
    // service's tenant URL (e.g. "/acme") survive as return_to: the 401
    // interceptor + login flow would keep echoing that broken path back,
    // bouncing the user into the same 404 forever instead of recovering.
    const path = url.split(/[?#]/)[0];
    // /invitations: the invite email's link signs the person in and lands them here (audit H4).
    return path === '/dashboard' || path.startsWith('/dashboard/') || path === '/invitations';
  }

  // Allow absolute URLs that start with our SSO issuer (for OIDC / service-originated login return_to)
  if (SSO_ISSUER_BASE && (url === SSO_ISSUER_BASE || url.startsWith(SSO_ISSUER_BASE + '/'))) {
    return true;
  }

  // The host is parsed, never substring-matched: "https://evil.example/?b=codevertexafrica.com" must
  // not make the login page an open redirect. Same rule as auth-api's SafeOAuthReturnTo.
  try {
    const parsed = new URL(url);
    if (LOCAL_APP_ORIGINS.includes(parsed.origin)) return true;
    const host = parsed.hostname.toLowerCase();
    const onPlatform = host === 'codevertexafrica.com' || host.endsWith('.codevertexafrica.com');
    return parsed.protocol === 'https:' && (onPlatform || OWN_DOMAIN_APP_HOSTS.includes(host));
  } catch {
    return false;
  }
}

/**
 * Returns a sanitized return URL, falling back to the default if invalid.
 */
export function getSafeReturnUrl(url: string | null | undefined, defaultUrl = '/'): string {
  return isValidReturnUrl(url) ? url! : defaultUrl;
}
