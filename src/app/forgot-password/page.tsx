'use client';

import { Loader2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';

import { AuthBrandScope, useAuthBrand } from '@/components/auth/AuthBrand';
import { AuthNotice, AuthShell } from '@/components/auth/AuthShell';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import apiClient from '@/lib/api-client';
import { authFlowHref } from '@/lib/auth-context';

function ForgotPasswordCard() {
  const searchParams = useSearchParams();
  const { flow } = useAuthBrand();
  const [email, setEmail] = useState(searchParams.get('email') ?? '');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [recovery, setRecovery] = useState(false);
  const backToSignIn = authFlowHref('/login', searchParams, email ? { login_hint: email } : undefined);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError(null);
    try {
      // The tenant only brands the email; auth-api falls back to the person's own tenant.
      await apiClient.post('/api/v1/auth/password-reset/request', { email, tenant_slug: flow.tenantSlug || undefined });
      setSent(true);
    } catch (err: any) {
      // Never reveal whether the email exists: only network and server failures are errors.
      const status = err.response?.status;
      if (!err.response || (status && status >= 500)) {
        setError('Something went wrong. Try again.');
      } else {
        setSent(true);
      }
    } finally {
      setIsLoading(false);
    }
  };

  if (recovery) {
    return <RecoveryCodeCard backToSignIn={backToSignIn} initialIdentifier={email} onBack={() => setRecovery(false)} />;
  }

  if (sent) {
    return (
      <AuthShell title="Check your email" subtitle={<>If an account exists for <span className="font-medium text-foreground">{email}</span>, a reset link is on its way.</>}>
        <div className="space-y-3">
          <p className="text-center text-sm text-muted-foreground">The link works for 30 minutes. Check your spam folder if it does not arrive.</p>
          <Button asChild className="h-12 w-full rounded-full text-base font-semibold"><Link href={backToSignIn}>Back to sign in</Link></Button>
          <Button variant="outline" className="h-12 w-full rounded-full text-base font-semibold" onClick={() => { setSent(false); setEmail(''); }}>Use another email</Button>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Reset your password"
      subtitle="Enter your email and we will send you a reset link"
      below={<Link href={backToSignIn} className="font-medium text-primary hover:underline">Back to sign in</Link>}
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        {error && <AuthNotice>{error}</AuthNotice>}
        <div className="space-y-1.5">
          <Label htmlFor="email">Email</Label>
          <Input id="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className="h-12 rounded-xl bg-card text-base" required autoFocus />
        </div>
        <Button type="submit" className="h-12 w-full rounded-full text-base font-semibold" disabled={isLoading}>
          {isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Send reset link'}
        </Button>
        <button type="button" className="block w-full text-center text-sm font-medium text-primary hover:underline" onClick={() => setRecovery(true)}>
          Send a code to my recovery email or phone instead
        </button>
      </form>
    </AuthShell>
  );
}

/**
 * Password reset by a code to the account's recovery email or WhatsApp phone. The answer to the
 * send never says whether the account exists; a verified code returns a reset token for the usual
 * reset page.
 */
function RecoveryCodeCard({ backToSignIn, initialIdentifier, onBack }: { backToSignIn: string; initialIdentifier: string; onBack: () => void }) {
  const router = useRouter();
  const [identifier, setIdentifier] = useState(initialIdentifier);
  const [channel, setChannel] = useState<'phone' | 'email'>('phone');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'start' | 'code'>('start');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await apiClient.post('/api/v1/auth/recovery/start', { identifier: identifier.trim(), channel });
      setStep('code');
    } catch (err: any) {
      const status = err.response?.status;
      if (status === 429) setError('Too many codes requested. Wait a few minutes and try again.');
      else if (err.response?.data?.code === 'invalid_identifier') setError('Enter your email address, or your phone number with its country code.');
      else setError('Something went wrong. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const verify = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { data } = await apiClient.post('/api/v1/auth/recovery/verify', { identifier: identifier.trim(), code: code.replace(/\s/g, '') });
      const params = new URLSearchParams({ token: data.reset_token });
      if (identifier.includes('@')) params.set('email', identifier.trim());
      router.push(`/reset-password?${params.toString()}`);
    } catch (err: any) {
      const apiCode = err.response?.data?.code;
      if (apiCode === 'code_invalid') setError('That code is not right. Try again.');
      else if (apiCode === 'code_locked') setError('Too many wrong codes. Ask for a new one.');
      else setError('That code has expired or was not sent. Ask for a new one.');
      setBusy(false);
    }
  };

  if (step === 'code') {
    return (
      <AuthShell
        title="Enter your code"
        subtitle="If the account has a recovery email or phone, we sent a 6-digit code to it."
        below={<Link href={backToSignIn} className="font-medium text-primary hover:underline">Back to sign in</Link>}
      >
        <form onSubmit={verify} className="space-y-5">
          {error && <AuthNotice>{error}</AuthNotice>}
          <div className="space-y-1.5">
            <Label htmlFor="recovery_code">Code</Label>
            <Input id="recovery_code" inputMode="numeric" autoComplete="one-time-code" placeholder="000000" maxLength={7} value={code} onChange={(e) => setCode(e.target.value)} className="h-12 rounded-xl bg-card text-center font-mono text-xl tracking-[0.3em]" autoFocus />
          </div>
          <Button type="submit" className="h-12 w-full rounded-full text-base font-semibold" disabled={busy || code.replace(/\s/g, '').length !== 6}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Continue'}
          </Button>
          <button type="button" className="block w-full text-center text-sm text-muted-foreground hover:text-foreground" disabled={busy} onClick={() => send()}>
            Resend code
          </button>
        </form>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Use a recovery contact"
      subtitle="Enter the email or phone you sign in with. We send a code to your recovery email or WhatsApp phone."
      below={<button type="button" onClick={onBack} className="font-medium text-primary hover:underline">Back to the reset link</button>}
    >
      <form onSubmit={send} className="space-y-5">
        {error && <AuthNotice>{error}</AuthNotice>}
        <div className="space-y-1.5">
          <Label htmlFor="identifier">Email or phone</Label>
          <Input id="identifier" autoComplete="username" placeholder="you@example.com or +254712345678" value={identifier} onChange={(e) => setIdentifier(e.target.value)} className="h-12 rounded-xl bg-card text-base" required autoFocus />
        </div>
        <div className="space-y-1.5">
          <Label>Send the code to my</Label>
          <div className="flex gap-2">
            {(['phone', 'email'] as const).map((c) => (
              <Button key={c} type="button" variant={channel === c ? 'default' : 'outline'} className="h-10 flex-1 rounded-full" onClick={() => setChannel(c)}>
                {c === 'phone' ? 'Recovery phone' : 'Recovery email'}
              </Button>
            ))}
          </div>
        </div>
        <Button type="submit" className="h-12 w-full rounded-full text-base font-semibold" disabled={busy || !identifier.trim()}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Send code'}
        </Button>
      </form>
    </AuthShell>
  );
}

export default function ForgotPasswordPage() {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-muted/40" />}>
      <AuthBrandScope>
        <ForgotPasswordCard />
      </AuthBrandScope>
    </Suspense>
  );
}
