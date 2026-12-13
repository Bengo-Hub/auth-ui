'use client';

/**
 * Second step of a sign-in that owes a second factor (password, social provider or passkey first).
 * No session exists yet: the API hands us a short-lived signed challenge, and the session cookie is
 * set only once one method checks out. The account's default method shows first; "Use another
 * method" lists the rest, and whichever passes first ends the step. An email or WhatsApp code is
 * sent when its method is opened, with a resend once the countdown runs out.
 */

import { Loader2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';

import { AuthBrandScope } from '@/components/auth/AuthBrand';
import { AuthNotice, AuthShell } from '@/components/auth/AuthShell';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import apiClient from '@/lib/api-client';
import { getSafeReturnUrl } from '@/lib/utils';

type Method = 'totp' | 'email' | 'phone' | 'backup_code';
interface MethodOption {
  method: Method;
  destination?: string;
}

const RESEND_SECONDS = 60;

/** Email and WhatsApp codes are sent by us; the authenticator and backup codes are already held. */
const isSentCode = (m: MethodOption) => m.method === 'email' || m.method === 'phone';

function methodLabel(m: MethodOption): string {
  if (m.method === 'totp') return 'Authenticator app';
  if (m.method === 'backup_code') return 'A backup code';
  if (m.method === 'phone') return `WhatsApp code to ${m.destination ?? 'your phone'}`;
  return `Email code to ${m.destination ?? 'your recovery email'}`;
}

function methodHint(m: MethodOption): string {
  if (m.method === 'totp') return 'Enter the 6-digit code from your authenticator app to finish signing in.';
  if (m.method === 'backup_code') return 'Enter one of the backup codes you saved when you set up the authenticator. Each works once.';
  if (m.method === 'phone') return `We sent a 6-digit code on WhatsApp to ${m.destination ?? 'your phone'}.`;
  return `We sent a 6-digit code to ${m.destination ?? 'your recovery email'}.`;
}

function MfaCard() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const challenge = searchParams.get('challenge') ?? '';
  const [methods, setMethods] = useState<MethodOption[]>([]);
  const [active, setActive] = useState<MethodOption | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sending, setSending] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const sentFor = useRef<Set<Method>>(new Set());

  const sendCode = useCallback(
    async (m: MethodOption) => {
      if (!isSentCode(m)) return;
      setSending(true);
      setError(null);
      try {
        await apiClient.post('/api/v1/auth/oauth/mfa/send', { challenge, method: m.method });
        sentFor.current.add(m.method);
        setCountdown(RESEND_SECONDS);
      } catch (err) {
        const res = (err as { response?: { status?: number } }).response;
        if (res?.status === 429) setError('Too many codes requested. Wait a few minutes, or use another method.');
        else setError('We could not send the code. Try again, or use another method.');
      } finally {
        setSending(false);
      }
    },
    [challenge],
  );

  const choose = useCallback(
    (m: MethodOption) => {
      setActive(m);
      setChoosing(false);
      setCode('');
      setError(null);
      if (isSentCode(m) && !sentFor.current.has(m.method)) void sendCode(m);
    },
    [sendCode],
  );

  useEffect(() => {
    if (!challenge) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    apiClient
      .post('/api/v1/auth/oauth/mfa/methods', { challenge })
      .then(({ data }) => {
        if (cancelled) return;
        const list: MethodOption[] = Array.isArray(data?.methods) && data.methods.length > 0 ? data.methods : [{ method: 'totp' }];
        setMethods(list);
        choose(list[0]);
      })
      .catch(() => {
        // Older API, or the methods call failed: the authenticator still works.
        if (cancelled) return;
        const list: MethodOption[] = [{ method: 'totp' }];
        setMethods(list);
        setActive(list[0]);
      })
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [challenge, choose]);

  useEffect(() => {
    if (countdown <= 0) return;
    const t = setTimeout(() => setCountdown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [countdown]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!active) return;
    const backup = active.method === 'backup_code';
    // A backup code keeps its dashes; the 6-digit codes drop spaces and dashes.
    const value = backup ? code.trim() : code.replace(/[\s-]/g, '');
    if (backup ? value.length < 8 : value.length !== 6) {
      setError(backup ? 'Enter the whole backup code.' : 'Enter the 6-digit code.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { data } = await apiClient.post('/api/v1/auth/oauth/mfa/verify', { challenge, method: active.method, code: value });
      const returnTo = getSafeReturnUrl(data?.return_to || searchParams.get('return_to'), '/dashboard');
      // The cookie is set now; the callback page loads the profile and follows return_to.
      router.replace(`/auth/callback?return_to=${encodeURIComponent(returnTo)}`);
    } catch (err) {
      const res = (err as { response?: { status?: number; data?: { code?: string } } }).response;
      const apiCode = res?.data?.code ?? '';
      if (apiCode === 'invalid_totp' || apiCode === 'code_invalid') setError('That code is not right. Try again.');
      else if (apiCode === 'code_expired') setError('That code has expired. Send a new one, or use another method.');
      else if (apiCode === 'code_locked') setError('Too many wrong codes. Send a new one, or use another method.');
      else if (res?.status === 429) setError('Too many wrong codes. Start the sign-in again.');
      else setError('This sign-in has expired. Start again.');
      setBusy(false);
    }
  };

  if (!challenge) {
    return (
      <AuthShell title="Sign-in expired" subtitle="Start the sign-in again to continue.">
        <Button asChild className="h-12 w-full rounded-full text-base font-semibold">
          <Link href="/login">Back to sign in</Link>
        </Button>
      </AuthShell>
    );
  }

  if (loading || !active) {
    return (
      <AuthShell title="Confirm it is you" subtitle="Loading your sign-in options.">
        <div className="flex justify-center py-6">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      </AuthShell>
    );
  }

  const others = methods.filter((m) => m.method !== active.method);

  if (choosing) {
    return (
      <AuthShell title="Choose how to confirm" subtitle="Any one of these finishes your sign-in.">
        <div className="space-y-3">
          {methods.map((m) => (
            <Button
              key={m.method}
              type="button"
              variant={m.method === active.method ? 'default' : 'outline'}
              className="h-12 w-full justify-start rounded-xl text-left"
              onClick={() => choose(m)}
            >
              {methodLabel(m)}
            </Button>
          ))}
          <button
            type="button"
            className="block w-full text-center text-sm text-muted-foreground hover:text-foreground"
            onClick={() => setChoosing(false)}
          >
            Back
          </button>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Confirm it is you" subtitle={methodHint(active)}>
      <form onSubmit={submit} className="space-y-5">
        {error && <AuthNotice>{error}</AuthNotice>}
        <div className="space-y-1.5">
          <Label htmlFor="mfa_code">{active.method === 'backup_code' ? 'Backup code' : 'Verification code'}</Label>
          {active.method === 'backup_code' ? (
            <Input
              key="backup"
              id="mfa_code"
              type="text"
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
              maxLength={40}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              className="h-14 rounded-xl bg-card text-center font-mono text-sm"
              autoFocus
            />
          ) : (
            <Input
              key="digits"
              id="mfa_code"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="000 000"
              maxLength={7}
              value={code}
              onChange={(e) => {
                const raw = e.target.value.replace(/[^0-9]/g, '');
                setCode(raw.length > 3 ? raw.slice(0, 3) + ' ' + raw.slice(3, 6) : raw);
              }}
              className="h-14 rounded-xl bg-card text-center font-mono text-2xl tracking-[0.3em]"
              autoFocus
            />
          )}
        </div>
        <Button type="submit" className="h-12 w-full rounded-full text-base font-semibold" disabled={busy}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Verify and sign in'}
        </Button>
        {isSentCode(active) && (
          <div className="text-center text-sm text-muted-foreground">
            {countdown > 0 ? (
              <span>You can ask for a new code in {countdown}s</span>
            ) : (
              <button type="button" className="font-medium text-primary hover:underline" disabled={sending} onClick={() => sendCode(active)}>
                {sending ? 'Sending...' : 'Resend code'}
              </button>
            )}
          </div>
        )}
        {others.length > 0 && (
          <button
            type="button"
            className="block w-full text-center text-sm font-medium text-primary hover:underline"
            onClick={() => setChoosing(true)}
          >
            Use another method
          </button>
        )}
        <p className="text-center text-xs text-muted-foreground">
          Lost access to all of these? Ask your organisation&apos;s administrator or Codevertex support to reset your
          sign-in confirmation. You can then add a recovery email or phone under Profile, Security.
        </p>
        <Link href="/login" className="block text-center text-sm text-muted-foreground hover:text-foreground">
          Use a different account
        </Link>
      </form>
    </AuthShell>
  );
}

export default function SocialMfaPage() {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-paper" />}>
      <AuthBrandScope>
        <MfaCard />
      </AuthBrandScope>
    </Suspense>
  );
}
