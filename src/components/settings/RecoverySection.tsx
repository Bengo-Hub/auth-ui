'use client';

/**
 * Recovery contacts and the default second-factor method (Security tab).
 *
 * A recovery email or phone can reset a forgotten password and stands in for a lost authenticator
 * on the second sign-in step. Every change needs two things: the code sent to the new contact, and
 * a fresh proof of one current factor (password, authenticator code, or a code to a current
 * contact). The old contacts are told about the change by auth-api.
 */

import { Loader2, LifeBuoy } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import apiClient from '@/lib/api-client';

type Method = 'totp' | 'email' | 'phone';
type ProofMethod = Method | 'password';

interface MethodOption {
  method: Method;
  destination?: string;
}
interface ProofOption {
  method: ProofMethod;
  destination?: string;
}

interface SecurityView {
  default_method: Method | '';
  chosen_default_method?: Method;
  methods: MethodOption[];
  recovery_email?: string;
  recovery_phone?: string;
  has_password: boolean;
  has_authenticator: boolean;
  proof_methods: ProofOption[];
}

type Change =
  | { kind: 'email' | 'phone'; remove: boolean }
  | { kind: 'default' };

const METHOD_LABEL: Record<Method, string> = {
  totp: 'Authenticator app',
  email: 'Code to my recovery email',
  phone: 'WhatsApp code to my recovery phone',
};

function proofLabel(p: ProofOption): string {
  if (p.method === 'password') return 'My password';
  if (p.method === 'totp') return 'Authenticator app code';
  if (p.method === 'phone') return `WhatsApp code to ${p.destination ?? 'my phone'}`;
  return `Email code to ${p.destination ?? 'my email'}`;
}

function apiError(err: unknown, fallback: string): string {
  const res = (err as { response?: { status?: number; data?: { code?: string; message?: string; error?: string } } }).response;
  const code = res?.data?.code ?? '';
  if (code === 'proof_invalid') return 'That confirmation did not check out. Try again.';
  if (code === 'code_invalid') return 'That code is not right.';
  if (code === 'code_expired' || code === 'proof_expired') return 'That code has expired. Send a new one.';
  if (code === 'code_locked' || code === 'proof_locked') return 'Too many wrong codes. Send a new one.';
  if (res?.status === 429) return 'Too many attempts. Wait a few minutes and try again.';
  return res?.data?.message || res?.data?.error || fallback;
}

export function RecoverySection({ disabled }: { disabled?: boolean }) {
  const { toast } = useToast();
  const [view, setView] = useState<SecurityView | null>(null);
  const [loading, setLoading] = useState(true);
  const [change, setChange] = useState<Change | null>(null);

  // Change form state
  const [value, setValue] = useState('');
  const [contactCode, setContactCode] = useState('');
  const [contactSent, setContactSent] = useState(false);
  const [defaultMethod, setDefaultMethod] = useState<Method>('totp');
  const [proofMethod, setProofMethod] = useState<ProofMethod>('password');
  const [proofCode, setProofCode] = useState('');
  const [proofSent, setProofSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const { data } = await apiClient.get<SecurityView>('/api/v1/auth/me/security');
      setView(data);
    } catch {
      setView(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const open = (c: Change) => {
    setChange(c);
    setValue('');
    setContactCode('');
    setContactSent(false);
    setProofCode('');
    setProofSent(false);
    setError(null);
    setDefaultMethod(view?.default_method || 'totp');
    setProofMethod(view?.proof_methods?.[0]?.method ?? 'password');
  };

  const sendContactCode = async () => {
    if (!change || change.kind === 'default') return;
    setBusy(true);
    setError(null);
    try {
      await apiClient.post('/api/v1/auth/me/security/contact/send-code', { kind: change.kind, value });
      setContactSent(true);
    } catch (err) {
      setError(apiError(err, 'We could not send the code.'));
    } finally {
      setBusy(false);
    }
  };

  const sendProofCode = async () => {
    setBusy(true);
    setError(null);
    try {
      await apiClient.post('/api/v1/auth/me/security/proof/send-code', { method: proofMethod });
      setProofSent(true);
    } catch (err) {
      setError(apiError(err, 'We could not send the code.'));
    } finally {
      setBusy(false);
    }
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!change) return;
    setBusy(true);
    setError(null);
    const proof = { method: proofMethod, code: proofMethod === 'password' ? proofCode : proofCode.replace(/\s/g, '') };
    try {
      let data: SecurityView;
      if (change.kind === 'default') {
        ({ data } = await apiClient.post<SecurityView>('/api/v1/auth/me/security/default-method', { method: defaultMethod, proof }));
      } else {
        const body: Record<string, unknown> = { proof, code: contactCode.replace(/\s/g, '') };
        body[change.kind] = change.remove ? '' : value;
        ({ data } = await apiClient.post<SecurityView>(`/api/v1/auth/me/security/recovery-${change.kind}`, body));
      }
      setView(data);
      setChange(null);
      toast({ title: 'Security details updated', description: 'We let your previous contacts know about the change.' });
    } catch (err) {
      setError(apiError(err, 'We could not save the change.'));
    } finally {
      setBusy(false);
    }
  };

  const inputCls = 'h-11 rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white';
  const proofOptions = view?.proof_methods ?? [];
  const needsContactCode = change && change.kind !== 'default' && !change.remove;
  const proofIsCode = proofMethod === 'email' || proofMethod === 'phone';

  return (
    <div>
      <div className="flex items-center gap-3 mb-6">
        <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-500/10 flex items-center justify-center">
          <LifeBuoy className="h-5 w-5 text-amber-500" />
        </div>
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white">Recovery and sign-in confirmation</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Choose how you confirm sign-ins, and where we send a code if you lose your phone or forget your password.
          </p>
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center py-6"><Loader2 className="w-5 h-5 animate-spin text-slate-400" /></div>
      ) : !view ? (
        <p className="text-sm text-slate-500">We could not load these settings. Refresh to try again.</p>
      ) : (
        <div className="space-y-4">
          <Row
            label="Default confirmation method"
            value={view.default_method ? METHOD_LABEL[view.default_method] : 'None set up yet'}
            action={!disabled && view.methods.length > 0 ? { text: 'Change', onClick: () => open({ kind: 'default' }) } : undefined}
          />
          <Row
            label="Recovery email"
            value={view.recovery_email || 'Not set'}
            action={!disabled ? { text: view.recovery_email ? 'Change' : 'Add', onClick: () => open({ kind: 'email', remove: false }) } : undefined}
            secondary={!disabled && view.recovery_email ? { text: 'Remove', onClick: () => open({ kind: 'email', remove: true }) } : undefined}
          />
          <Row
            label="Recovery phone (WhatsApp)"
            value={view.recovery_phone || 'Not set'}
            action={!disabled ? { text: view.recovery_phone ? 'Change' : 'Add', onClick: () => open({ kind: 'phone', remove: false }) } : undefined}
            secondary={!disabled && view.recovery_phone ? { text: 'Remove', onClick: () => open({ kind: 'phone', remove: true }) } : undefined}
          />

          {change && (
            <form onSubmit={save} className="mt-2 space-y-4 rounded-xl border border-slate-200 dark:border-slate-700 p-4 max-w-md">
              {error && <p className="text-sm text-rose-600">{error}</p>}

              {change.kind === 'default' && (
                <div className="space-y-2">
                  <Label>Confirm sign-ins with</Label>
                  <select
                    className={`${inputCls} w-full px-3`}
                    value={defaultMethod}
                    onChange={(e) => setDefaultMethod(e.target.value as Method)}
                  >
                    {view.methods.map((m) => (
                      <option key={m.method} value={m.method}>{METHOD_LABEL[m.method]}</option>
                    ))}
                  </select>
                </div>
              )}

              {needsContactCode && (
                <div className="space-y-2">
                  <Label>{change.kind === 'email' ? 'New recovery email' : 'New recovery phone, with country code'}</Label>
                  <div className="flex gap-2">
                    <Input
                      type={change.kind === 'email' ? 'email' : 'tel'}
                      placeholder={change.kind === 'email' ? 'you@example.com' : '+254712345678'}
                      value={value}
                      onChange={(e) => { setValue(e.target.value); setContactSent(false); }}
                      className={inputCls}
                    />
                    <Button type="button" variant="outline" className="h-11 rounded-xl" disabled={busy || !value.trim()} onClick={sendContactCode}>
                      {contactSent ? 'Resend' : 'Send code'}
                    </Button>
                  </div>
                  {contactSent && (
                    <Input
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      placeholder="Code sent to the new contact"
                      value={contactCode}
                      onChange={(e) => setContactCode(e.target.value)}
                      className={inputCls}
                    />
                  )}
                </div>
              )}

              {change.kind !== 'default' && change.remove && (
                <p className="text-sm text-slate-600 dark:text-slate-300">
                  Remove your recovery {change.kind === 'email' ? 'email' : 'phone'}? Confirm it is you below.
                </p>
              )}

              <div className="space-y-2">
                <Label>Confirm it is you with</Label>
                <select
                  className={`${inputCls} w-full px-3`}
                  value={proofMethod}
                  onChange={(e) => { setProofMethod(e.target.value as ProofMethod); setProofCode(''); setProofSent(false); }}
                >
                  {proofOptions.map((p) => (
                    <option key={p.method} value={p.method}>{proofLabel(p)}</option>
                  ))}
                </select>
                {proofIsCode && !proofSent ? (
                  <Button type="button" variant="outline" className="h-11 rounded-xl" disabled={busy} onClick={sendProofCode}>
                    Send me a code
                  </Button>
                ) : (
                  <Input
                    type={proofMethod === 'password' ? 'password' : 'text'}
                    inputMode={proofMethod === 'password' ? undefined : 'numeric'}
                    placeholder={proofMethod === 'password' ? 'Current password' : '6-digit code'}
                    value={proofCode}
                    onChange={(e) => setProofCode(e.target.value)}
                    className={inputCls}
                  />
                )}
                {proofIsCode && proofSent && (
                  <button type="button" className="text-xs text-primary hover:underline" disabled={busy} onClick={sendProofCode}>
                    Resend code
                  </button>
                )}
              </div>

              <div className="flex gap-2">
                <Button type="submit" className="h-11 rounded-xl font-bold" disabled={busy || !proofCode || (!!needsContactCode && !contactCode)}>
                  {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Save'}
                </Button>
                <Button type="button" variant="ghost" className="h-11 rounded-xl" onClick={() => setChange(null)}>
                  Cancel
                </Button>
              </div>
            </form>
          )}
        </div>
      )}
    </div>
  );
}

function Row({
  label,
  value,
  action,
  secondary,
}: {
  label: string;
  value: string;
  action?: { text: string; onClick: () => void };
  secondary?: { text: string; onClick: () => void };
}) {
  return (
    <div className="flex items-center justify-between gap-4 p-4 rounded-xl border border-slate-100 dark:border-slate-800">
      <div>
        <p className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">{label}</p>
        <p className="text-sm font-medium text-slate-900 dark:text-white">{value}</p>
      </div>
      <div className="flex gap-2">
        {secondary && (
          <Button type="button" variant="ghost" size="sm" className="rounded-xl text-rose-500" onClick={secondary.onClick}>
            {secondary.text}
          </Button>
        )}
        {action && (
          <Button type="button" variant="outline" size="sm" className="rounded-xl" onClick={action.onClick}>
            {action.text}
          </Button>
        )}
      </div>
    </div>
  );
}
