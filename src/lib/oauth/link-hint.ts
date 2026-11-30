import { oauthProviders } from './catalog';

/** Account settings, Sign-in methods: where a provider is linked to the signed-in account. */
export const SIGN_IN_METHODS_PATH = '/dashboard/profile';

function providerName(providerId: string): string {
  return oauthProviders.find((p) => p.id === providerId)?.name ?? providerId;
}

/**
 * True when a social sign-in failed because the provider account is not linked to anyone yet and
 * the provider proves no email to match an account by (TikTok). auth-api's ErrSocialAccountNotLinked.
 */
export function isNotLinkedError(error: string | null): boolean {
  return !!error && error.toLowerCase().includes('is not linked to a codevertex account yet');
}

/**
 * The hint under a social sign-in refusal that usually means "this provider is not linked to the
 * account you already have": the provider account is not linked yet, the organisation refused a
 * new account, or the provider's email is already used by an account it cannot vouch for. Returns
 * null for any other error.
 */
export function socialLinkHint(error: string | null, providerId: string | null): string | null {
  if (!error || !providerId) return null;
  const e = error.toLowerCase();
  const name = providerName(providerId);
  if (isNotLinkedError(error)) {
    // auth-api names the provider account that tried ("the TikTok account "Eng.T" is not linked"),
    // so someone signed in to another TikTok account in this browser sees which one it was.
    const tried = /account "([^"]+)" is not linked/i.exec(error)?.[1];
    if (tried) {
      return `You are signed in to ${name} as "${tried}", which is not linked to a Codevertex account. If you linked a different ${name} account, sign out of ${name} and try again. Otherwise sign in below with your email or Google, and we link "${tried}" for you.`;
    }
    return `${name} does not share your email, so we cannot match it to your account. Sign in below with your email or Google, and we link ${name} for you. Next time ${name} signs you in directly.`;
  }
  const refused =
    e.includes('you do not have access to this organisation') || e.includes('an account with this email already exists');
  if (!refused) return null;
  return `Already have an account? Sign in with your email, then link ${name} in Account settings.`;
}

/**
 * The return_to for "sign in, then link this provider": Sign-in methods starts the link on its own
 * and, once linked, continues to where the person was going (next).
 */
export function linkAfterSignInReturnTo(providerId: string, next: string | null): string {
  const params = new URLSearchParams({ tab: 'security', link: providerId });
  if (next) params.set('next', next);
  return `${SIGN_IN_METHODS_PATH}?${params.toString()}`;
}
