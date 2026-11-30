'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect } from 'react';

import { AuthBrandScope, useAuthBrand } from '@/components/auth/AuthBrand';
import { AuthDivider, AuthNotice, AuthShell } from '@/components/auth/AuthShell';
import { LoginForm } from '@/components/auth/LoginForm';
import { OAuthButtonGroup, recallOAuthReturnTo } from '@/components/auth/OAuthButtons';
import { useAuth } from '@/hooks/useAuth';
import { authFlowHref } from '@/lib/auth-context';
import { currentSignInPath, mfaEnrollmentHref } from '@/lib/mfa-enrollment';
import { isNotLinkedError, linkAfterSignInReturnTo, socialLinkHint } from '@/lib/oauth/link-hint';

/**
 * reason=mfa_setup: the organisation's policy covers the person and the account has no
 * authenticator yet. A person already signed in (a social sign-in landed in a tenant without the
 * rule) goes straight to the setup, which signs them out and returns here to sign in with the code.
 */
function MfaSetupHop() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const setup = searchParams.get('reason') === 'mfa_setup';
  const { user } = useAuth(setup);
  useEffect(() => {
    if (setup && user?.id) router.replace(mfaEnrollmentHref(currentSignInPath()));
  }, [setup, user?.id, router]);
  return null;
}

function OAuthErrorBanner() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const error = searchParams.get('oauth_error');
  const provider = searchParams.get('oauth_provider');
  const notLinked = !!provider && isNotLinkedError(error);
  // An unlinked TikTok: the next sign-in on this page goes on to Sign-in methods, which links
  // TikTok and then continues to the app the person was signing in to.
  useEffect(() => {
    if (!notLinked || searchParams.get('return_to')?.startsWith('/dashboard/profile')) return;
    const params = new URLSearchParams(searchParams.toString());
    params.set('return_to', linkAfterSignInReturnTo(provider!, searchParams.get('return_to') || recallOAuthReturnTo()));
    router.replace(`/login?${params.toString()}`);
  }, [notLinked, provider, searchParams, router]);
  if (!error) return null;
  const hint = socialLinkHint(error, provider);
  if (notLinked) {
    return (
      <div className="mb-5">
        <AuthNotice tone="info">
          {hint}
        </AuthNotice>
      </div>
    );
  }
  return (
    <div className="mb-5">
      <AuthNotice>
        {error === 'access_denied' ? 'Sign-in was cancelled.' : `Sign-in failed: ${decodeURIComponent(error)}`}
        {hint && <span className="mt-1 block">{hint}</span>}
      </AuthNotice>
    </div>
  );
}

/** Customers, riders and students create their own account; everyone else creates an organisation. */
function SignUpPrompt() {
  const searchParams = useSearchParams();
  const brand = useAuthBrand();
  const { flow } = brand;
  if (flow.isCustomerApp || (!brand.isPlatform && flow.tenantSlug)) {
    return (
      <>
        New to {brand.name}?{' '}
        <Link href={authFlowHref('/signup', searchParams)} className="font-medium text-primary hover:underline">
          Create an account
        </Link>
      </>
    );
  }
  return (
    <>
      No account yet?{' '}
      <Link href={authFlowHref('/signup', searchParams)} className="font-medium text-primary hover:underline">
        Create one
      </Link>
    </>
  );
}

function LoginCard() {
  return (
    <AuthShell title="Sign in" below={<SignUpPrompt />}>
      <MfaSetupHop />
      <OAuthErrorBanner />
      <OAuthButtonGroup after={<AuthDivider />} />
      <LoginForm />
    </AuthShell>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-muted/40" />}>
      <AuthBrandScope>
        <LoginCard />
      </AuthBrandScope>
    </Suspense>
  );
}
